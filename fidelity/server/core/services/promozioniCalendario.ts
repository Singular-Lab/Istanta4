import { QueryTypes } from 'sequelize';
import type { KitCalendario, PeriodoCalendario, PromoLetta } from '../../../lib/consultazione/calendarioPromo';
import { nomeKitOTitolo } from '../../../lib/produzione/nomeKit';
import { STATO_LAVORAZIONE_KIT_RUNTIME, STATO_PROMO, TIPO_KIT_DESIGN, TIPO_LAVORAZIONE } from '../../../lib/enums';
import type { AmbitoGdo } from '../accessi/contestoAccesso';
import { sequelize } from '../db/SequelizeConnector';
import { condizioneAmbitoGdo, NOME_AREA, NOME_CANALE } from '../repositories/MaterialiRepository';

/** Le promozioni della GDO dell'ambito che toccano il periodo, con il numero dei loro volantini pubblicati. */
export type FontePromozioniCalendario = (periodo: PeriodoCalendario, ambito: AmbitoGdo) => Promise<PromoLetta[]>;

/**
 * Le promozioni non eliminate della GDO, anche senza kit, la cui validita' (giorni del calendario
 * italiano) tocca il periodo. Dei kit si contano solo i volantini PUBBLICATI non manuali: con almeno
 * uno la promozione ha il dettaglio di consultazione. Escono anche i kit volantino e POP pubblicati e
 * non manuali, con formato, canale e area. Lo stato della promozione e dei kit non esce di qui.
 */
export const promozioniCalendarioDalDb: FontePromozioniCalendario = async (periodo, ambito) => {
  const sostituzioni: Record<string, unknown> = {
    dal: periodo.dal,
    al: periodo.al,
    fuso: 'Europe/Rome',
    eliminata: STATO_PROMO.ELIMINATA,
    pubblicato: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO,
    manuale: TIPO_KIT_DESIGN.MANUALE,
    volantino: TIPO_LAVORAZIONE.VOLANTINO,
  };
  const condizioni = [
    'p.stato <> :eliminata',
    'p.validita_dal IS NOT NULL',
    'p.validita_al IS NOT NULL',
    '(p.validita_dal AT TIME ZONE :fuso)::date <= CAST(:al AS date)',
    '(p.validita_al AT TIME ZONE :fuso)::date >= CAST(:dal AS date)',
  ];
  const gdo = condizioneAmbitoGdo(ambito, sostituzioni);
  if (gdo) condizioni.push(gdo);

  const righe = await sequelize.query<{
    id: string;
    nome: string | null;
    dal: string;
    al: string;
    id_gdo: string | null;
    nome_gdo: string | null;
    volantini: number;
  }>(
    `SELECT p.id_promo::text AS id, p.nome_promo AS nome,
            to_char((p.validita_dal AT TIME ZONE :fuso)::date, 'YYYY-MM-DD') AS dal,
            to_char((p.validita_al AT TIME ZONE :fuso)::date, 'YYYY-MM-DD') AS al,
            p.gdo::text AS id_gdo, g.nome_gdo,
            (SELECT count(*)::int
               FROM runtime_kit k
               JOIN formati fo ON fo.id_formati = k.id_formato
              WHERE k.id_promo = p.id_promo
                AND k.stato_lavorazione = :pubblicato
                AND k.tipo <> :manuale
                AND fo.tipo_lavorazione_formati = :volantino) AS volantini
       FROM promo p
       LEFT JOIN gdo g ON g.id_gdo::text = p.gdo
      WHERE ${condizioni.join(' AND ')}`,
    { replacements: sostituzioni, type: QueryTypes.SELECT }
  );
  const kitPerPromo = await kitPubblicati(righe.map(r => r.id));
  return righe.map(r => ({
    id: r.id,
    nome: r.nome ?? '',
    dal: r.dal,
    al: r.al,
    idGdo: r.id_gdo ?? '',
    nomeGdo: r.nome_gdo,
    volantiniPubblicati: Number(r.volantini) || 0,
    kit: kitPerPromo.get(r.id) ?? [],
  }));
};

/** Kit volantino e POP PUBBLICATI e non manuali delle promozioni, per promozione. */
async function kitPubblicati(idPromo: readonly string[]): Promise<Map<string, KitCalendario[]>> {
  const perPromo = new Map<string, KitCalendario[]>();
  if (idPromo.length === 0) return perPromo;
  const righe = await sequelize.query<{
    id: string;
    id_promo: string;
    titolo: string | null;
    tipo_lavorazione: number;
    nome_formato: string | null;
    id_canale: string | null;
    nome_canale: string;
    id_area: string | null;
    nome_area: string;
  }>(
    `SELECT k.id::text AS id, k.id_promo AS id_promo, k.titolo, fo.tipo_lavorazione_formati AS tipo_lavorazione,
            COALESCE(NULLIF(fo.nome_formati, ''), fo.codice_formati) AS nome_formato,
            k.id_canale::text AS id_canale, ${NOME_CANALE} AS nome_canale,
            k.id_area::text AS id_area, ${NOME_AREA} AS nome_area
       FROM runtime_kit k
       JOIN formati fo ON fo.id_formati = k.id_formato
       LEFT JOIN aree a ON a.id_aree = k.id_area
       LEFT JOIN canali c ON c.id_canali = k.id_canale
      WHERE k.id_promo IN (:idPromo)
        AND k.stato_lavorazione = :pubblicato
        AND k.tipo <> :manuale
        AND fo.tipo_lavorazione_formati IN (:tipi)`,
    {
      replacements: {
        idPromo: [...idPromo],
        pubblicato: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO,
        manuale: TIPO_KIT_DESIGN.MANUALE,
        tipi: [TIPO_LAVORAZIONE.VOLANTINO, TIPO_LAVORAZIONE.POP],
      },
      type: QueryTypes.SELECT,
    }
  );
  for (const r of righe) {
    const kit: KitCalendario = {
      id: r.id,
      tipo: Number(r.tipo_lavorazione) === TIPO_LAVORAZIONE.POP ? 'POP' : 'VOL',
      nome: nomeKitOTitolo({ formato: r.nome_formato, insegna: r.nome_canale, area: r.nome_area, titolo: r.titolo }),
      canale: { id: r.id_canale ?? '', nome: r.nome_canale },
      area: { id: r.id_area ?? '', nome: r.nome_area },
    };
    perPromo.set(r.id_promo, [...(perPromo.get(r.id_promo) ?? []), kit]);
  }
  return perPromo;
}
