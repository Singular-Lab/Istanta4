import dayjs from 'dayjs';
import isBetween from 'dayjs/plugin/isBetween';
import { Op, type WhereOptions } from 'sequelize';
import { STATO_PROMO } from '../../../../lib/enums';
import type { PromoResponseDTO } from '../../dto';
import type { PromoAttributes } from '../../models/promo';
import { RuntimeKit } from '../../models/runtime_kit';
import { Tracciati } from '../../models/tracciati';
import type { IPromoRepository } from '../../repositories/PromoRepository';
import { normalizePromoModel } from '../../utils/PromoModelUtils';
dayjs.extend(isBetween);

/**
 * Copia congelata di getAllPromo e getAllPromoStorico com'erano prima dei conteggi raggruppati
 * (PromoService, dicembre 2026): tutte le colonne delle promo, poi per ogni promo i kit interi e,
 * se non ne ha, i suoi tracciati. Non va aggiornata: e' il riferimento con cui i test
 * d'integrazione confrontano, byte per byte, la risposta di oggi.
 */

async function eliminabileDefinitivamente(idPromo: string, kitCollegati: number): Promise<boolean> {
  return kitCollegati === 0 && (await Tracciati.count({ where: { id_promo_tracciati: idPromo } })) === 0;
}

/** GET /api/promo di prima: 1 + N query, piu' una per ogni promo senza kit. */
export async function getAllPromoDiPrima(promoRepository: IPromoRepository): Promise<PromoResponseDTO[]> {
  const promo = await promoRepository.findAll();
  if (promo.length === 0) return [];
  return Promise.all(promo.map(async p => {
    const promoData = normalizePromoModel(p);
    const kitCollegati = await RuntimeKit.findAll({ where: { id_promo: promoData.id_promo }, raw: true });
    const isDeletable = await eliminabileDefinitivamente(promoData.id_promo, kitCollegati.length);
    return {
      id: promoData.id_promo,
      nome: promoData.nome_promo,
      data_registrazione: promoData.data_registrazione,
      validita_dal: promoData.validita_dal,
      validita_al: promoData.validita_al,
      data_scadenza: promoData.data_scadenza as Date,
      offset_visibilita: promoData.offset_visibilita,
      stato: promoData.stato,
      context: Array.isArray(promoData.context) ? promoData.context : [],
      gdo: promoData.gdo,
      is_active: dayjs().isBetween(dayjs(promoData.validita_dal), dayjs(promoData.validita_al), null, '[]'),
      is_expired: dayjs().isAfter(dayjs(promoData.validita_al)),
      days_until_expiry: dayjs(promoData.data_scadenza).diff(dayjs(), 'day'),
      days_since_start: dayjs().diff(dayjs(promoData.validita_dal), 'day'),
      is_deletable: isDeletable,
      numero_kit_collegati: kitCollegati.length,
    };
  }));
}

/** GET /api/promo/storico di prima: stesse query per promo, chiavi nel suo ordine e context grezzo. */
export async function getAllPromoStoricoDiPrima(promoRepository: IPromoRepository): Promise<PromoResponseDTO[]> {
  const promo = await promoRepository.findAllWithOptions({
    where: {
      stato: { [Op.in]: [STATO_PROMO.VALIDA, STATO_PROMO.VALIDA_CON_ERRORI, STATO_PROMO.ARCHIVIATA] },
    } as WhereOptions<PromoAttributes>,
    raw: true,
    order: [['data_registrazione', 'DESC']],
  });
  return await Promise.all(promo.map(async p => {
    const kitCollegati = await RuntimeKit.findAll({ where: { id_promo: p.id_promo }, raw: true });
    const isDeletable = await eliminabileDefinitivamente(p.id_promo, kitCollegati.length);
    return {
      id: p.id_promo,
      nome: p.nome_promo,
      data_scadenza: p.data_scadenza,
      data_registrazione: p.data_registrazione,
      validita_dal: p.validita_dal,
      validita_al: p.validita_al,
      stato: p.stato,
      offset_visibilita: p.offset_visibilita,
      context: p.context,
      gdo: p.gdo,
      is_active: dayjs().isBetween(dayjs(p.validita_dal), dayjs(p.validita_al), null, '[]'),
      is_expired: dayjs().isAfter(dayjs(p.validita_al)),
      days_until_expiry: dayjs(p.data_scadenza).diff(dayjs(), 'day'),
      days_since_start: dayjs().diff(dayjs(p.validita_dal), 'day'),
      is_deletable: isDeletable,
      numero_kit_collegati: kitCollegati.length,
    };
  })) as PromoResponseDTO[];
}
