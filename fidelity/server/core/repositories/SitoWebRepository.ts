import { Op, QueryTypes, type Transaction } from 'sequelize';
import { STATO_LAVORAZIONE_KIT_RUNTIME, STATO_PROMO } from '../../../lib/enums';
import type { ChiaviOfferte, ModificaRitocchi } from '../../../lib/sitoWeb/tipi';
import { sequelize } from '../db';
import { GDO } from '../models/gdo';
import { RitoccoWeb } from '../models/ritocchi_web';
import { SitoWebGdo, type SitoWebGdoAttributes } from '../models/sito_web_gdo';
import { VolantinoWeb, type VolantinoWebAttributes } from '../models/volantini_web';
import { FUSO_PROMO } from '../utils/statoAutomaticoPromo';

/**
 * La gestione del sito delle offerte nel database (tabelle della migrazione 0033): la riga della GDO,
 * l'elenco dei volantini, le scelte su ognuno e i ritocchi. I controlli sui corpi e gli esiti stanno in
 * SitoWebService; quello che il sito mostra (indirizzi, volantini visibili) si legge da SitoPubblicoRepository.
 */

export type ValoriSito = Partial<Omit<SitoWebGdoAttributes, 'id_gdo' | 'versione' | 'aggiornato_il' | 'aggiornato_da'>>;
export type ScelteVolantino = Partial<Omit<VolantinoWebAttributes, 'id_runtime_kit'>>;

/** Un kit della GDO con le scelte per il sito. */
export interface VolantinoDellaGdo {
  idKit: string;
  titolo: string;
  formato: string | null;
  idCanale: string;
  insegna: string | null;
  idArea: string;
  area: string | null;
  promo: string;
  /** Le date vive della promozione, giorni di Roma. */
  dal: string;
  al: string;
  ritiratoIl: Date | null;
  motivoRitiro: string | null;
  nomeSito: string | null;
  inEvidenza: boolean;
}

export interface ISitoWebRepository {
  sito(idGdo: string): Promise<SitoWebGdoAttributes | null>;
  nomeGdo(idGdo: string): Promise<string>;
  /**
   * Salva solo i valori indicati e alza la versione. `versione` e' quella letta da chi salva, 0 se la riga
   * non c'era: false, senza scrivere, se nel frattempo ne e' stata salvata un'altra.
   */
  salvaSito(idGdo: string, versione: number, valori: ValoriSito, idUtente: string): Promise<boolean>;
  /**
   * I kit della GDO, pubblicati o con un'edizione, la cui promozione non e' finita `oggi`; mai quelli
   * eliminati, da soli o con la promozione. La GDO e' quella dell'area confermata dal canale. Quali possono
   * andare sul sito lo dice IEdizioneWebService.
   */
  volantini(idGdo: string, oggi: string, idKit?: string): Promise<VolantinoDellaGdo[]>;
  salvaVolantino(idKit: string, scelte: ScelteVolantino): Promise<void>;
  /** Quante offerte ha ogni edizione, contate dal database: il contenuto non si legge. */
  offerteDelleEdizioni(idEdizione: readonly string[]): Promise<Map<string, number>>;
  /** Le chiavi dei prodotti dell'ultima edizione, per id del kit; un kit senza edizioni non compare. */
  chiaviSulSito(idKit: readonly string[]): Promise<Map<string, ChiaviOfferte>>;
  salvaRitocchi(idKit: string, modifica: ModificaRitocchi, idUtente: string): Promise<void>;
}

/** ISitoWebRepository.salvaSito, anche dentro la transazione di un altro salvataggio (la regia). */
export async function salvaRigaSito(
  idGdo: string, versione: number, valori: ValoriSito, idUtente: string, transaction?: Transaction
): Promise<boolean> {
  if (versione === 0) {
    const [, creata] = await SitoWebGdo.findOrCreate({
      where: { id_gdo: idGdo }, defaults: { id_gdo: idGdo, ...valori, aggiornato_da: idUtente }, transaction,
    });
    return creata;
  }
  const [righe] = await SitoWebGdo.update(
    { ...valori, versione: versione + 1, aggiornato_il: new Date(), aggiornato_da: idUtente },
    { where: { id_gdo: idGdo, versione }, transaction }
  );
  return righe === 1;
}

const giorno = (colonna: string): string => `to_char(${colonna} AT TIME ZONE :fuso, 'YYYY-MM-DD')`;

export class SitoWebRepository implements ISitoWebRepository {
  async sito(idGdo: string): Promise<SitoWebGdoAttributes | null> {
    return SitoWebGdo.findByPk(idGdo, { raw: true });
  }

  async nomeGdo(idGdo: string): Promise<string> {
    return (await GDO.findByPk(idGdo, { attributes: ['nome_gdo'], raw: true }))?.nome_gdo ?? '';
  }

  salvaSito(idGdo: string, versione: number, valori: ValoriSito, idUtente: string): Promise<boolean> {
    return salvaRigaSito(idGdo, versione, valori, idUtente);
  }

  async volantini(idGdo: string, oggi: string, idKit?: string): Promise<VolantinoDellaGdo[]> {
    return sequelize.query<VolantinoDellaGdo>(
      `SELECT k.id::text AS "idKit", k.titolo, fo.nome_formati AS formato,
              k.id_canale::text AS "idCanale", c.nome_canali AS insegna, k.id_area::text AS "idArea", a.nome_aree AS area,
              p.nome_promo AS promo, ${giorno('p.validita_dal')} AS dal, ${giorno('p.validita_al')} AS al,
              v.ritirato_il AS "ritiratoIl", v.motivo_ritiro AS "motivoRitiro", v.nome_sito AS "nomeSito",
              COALESCE(v.in_evidenza, FALSE) AS "inEvidenza"
       FROM runtime_kit k
       JOIN promo p ON p.id_promo = k.id_promo AND p.stato::text <> :promoEliminata
       JOIN aree a ON a.id_aree = k.id_area AND a.id_gdo_aree = :idGdo
       JOIN canali c ON c.id_canali = k.id_canale AND c.id_gdo_canali = :idGdo
       LEFT JOIN formati fo ON fo.id_formati = k.id_formato
       LEFT JOIN volantini_web v ON v.id_runtime_kit = k.id
       WHERE (p.validita_al AT TIME ZONE :fuso)::date >= CAST(:oggi AS date)
         AND k.stato_lavorazione::text <> :eliminato
         AND (k.stato_lavorazione::text = :pubblicato OR EXISTS (SELECT 1 FROM edizioni_web e WHERE e.id_runtime_kit = k.id))
         ${idKit === undefined ? '' : 'AND k.id = :idKit'}
       ORDER BY p.validita_dal, p.nome_promo, c.nome_canali, a.nome_aree, k.id`,
      {
        replacements: {
          idGdo, oggi, idKit, fuso: FUSO_PROMO, promoEliminata: STATO_PROMO.ELIMINATA,
          pubblicato: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO, eliminato: STATO_LAVORAZIONE_KIT_RUNTIME.ELIMINATO,
        },
        type: QueryTypes.SELECT,
      }
    );
  }

  async salvaVolantino(idKit: string, scelte: ScelteVolantino): Promise<void> {
    await sequelize.transaction(async transaction => {
      await VolantinoWeb.findOrCreate({ where: { id_runtime_kit: idKit }, transaction });
      await VolantinoWeb.update(scelte, { where: { id_runtime_kit: idKit }, transaction });
    });
  }

  async offerteDelleEdizioni(idEdizione: readonly string[]): Promise<Map<string, number>> {
    if (idEdizione.length === 0) return new Map();
    const righe = await sequelize.query<{ id: string; offerte: number }>(
      `SELECT e.id::text AS id, jsonb_array_length(e.contenuto -> 'offerte') AS offerte FROM edizioni_web e WHERE e.id IN (:idEdizione)`,
      { replacements: { idEdizione }, type: QueryTypes.SELECT }
    );
    return new Map(righe.map(({ id, offerte }) => [id, offerte]));
  }

  async chiaviSulSito(idKit: readonly string[]): Promise<Map<string, ChiaviOfferte>> {
    if (idKit.length === 0) return new Map();
    const righe = await sequelize.query<{ id: string; chiavi: ChiaviOfferte }>(
      `SELECT DISTINCT ON (e.id_runtime_kit) e.id_runtime_kit::text AS id, e.privato -> 'chiavi' AS chiavi
       FROM edizioni_web e
       WHERE e.id_runtime_kit IN (:idKit)
       ORDER BY e.id_runtime_kit, e.versione DESC`,
      { replacements: { idKit }, type: QueryTypes.SELECT }
    );
    return new Map(righe.map(({ id, chiavi }) => [id, chiavi]));
  }

  async salvaRitocchi(idKit: string, { salva, togli }: ModificaRitocchi, idUtente: string): Promise<void> {
    await sequelize.transaction(async transaction => {
      if (togli.length > 0) {
        await RitoccoWeb.destroy({
          where: { id_runtime_kit: idKit, [Op.or]: togli.map(({ chiave, tipo }) => ({ chiave_prodotto: chiave, tipo })) }, transaction,
        });
      }
      // Lo stesso ritocco due volte in un INSERT solo sarebbe un errore del database: vale l'ultimo
      const ultimi = new Map(salva.map(ritocco => [`${ritocco.tipo} ${ritocco.chiave}`, ritocco]));
      await RitoccoWeb.bulkCreate(
        [...ultimi.values()].map(({ chiave, tipo, valore }) => ({
          id_runtime_kit: idKit, chiave_prodotto: chiave, tipo, valore, creato_il: new Date(), creato_da: idUtente,
        })),
        { updateOnDuplicate: ['valore', 'creato_il', 'creato_da'], transaction }
      );
    });
  }
}
