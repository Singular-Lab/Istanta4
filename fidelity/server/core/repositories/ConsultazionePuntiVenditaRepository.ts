import { QueryTypes } from 'sequelize';
import { TIPO_LAVORAZIONE } from '../../../lib/enums';
import { sequelize } from '../db';
import { MINIMO_EDIZIONI_INSEGNA } from '../utils/storiaPuntoVendita';
import { CHIAVE_RETTIFICHE_VOLANTINI } from '../utils/metadatiPuntoVendita';
import { DATA_EDIZIONE, KIT_VALIDI, presenzaNonRettificata, SOSTITUZIONI_FISSE } from './PuntiVenditaVolantinoRepository';

/**
 * Letture dei punti vendita per le pagine di consultazione (/api/punti-vendita), sempre
 * dentro una GDO: un punto vendita di un'altra GDO non esce mai. Una query sola, con canale e
 * area della combinazione; nessuna colonna dei dispositivi o dei contesti display.
 * Per l'elenco, una seconda query riassume i volantini dei PV anno per anno (storiaInElenco), una
 * terza dice quali combinazioni canale/area hanno volantini (combinazioniDeiVolantini) e una quarta
 * conta le assenze dei PV dai volantini della loro combinazione (assenzeInElenco).
 */

/** Una riga di punti_vendita con canale e area della sua combinazione (null se mancano). */
export interface RigaPuntoVenditaConsultazione {
  id: string;
  nome: string;
  ragione_sociale: string | null;
  indirizzo: string | null;
  cap: string | null;
  citta: string | null;
  provincia: string | null;
  regione: string | null;
  telefono: string | null;
  meta: Record<string, unknown> | null;
  /** Le colonne numeriche arrivano da pg anche come testo. */
  lat: number | string | null;
  lon: number | string | null;
  id_canale: string | null;
  nome_canale: string | null;
  codice_canale: string | null;
  id_area: string | null;
  nome_area: string | null;
  codice_area: string | null;
}

/** I volantini di un PV in un anno con un canale (stessi kit validi e stessa data della storia del PV). */
export interface RigaStoriaInElenco {
  id_punto_vendita: string;
  anno: number;
  id_canale: string | null;
  nome_canale: string;
  volantini: number;
}

/**
 * Le assenze recenti di un PV dai volantini della sua combinazione con la lista registrata: dalla
 * data indicata (o dalla sua prima comparsa, se piu' recente) in poi, e se manca dal piu' recente.
 */
export interface RigaAssenzeInElenco {
  id_punto_vendita: string;
  /** I volantini della combinazione del PV con la lista registrata, nella finestra. */
  volantini: number;
  /** In quanti di quei volantini il PV c'e'. */
  presenze: number;
  /** Il volantino piu' recente della combinazione e' piu' nuovo dell'ultimo in cui il PV c'e'. */
  assente_ultimo: boolean;
}

/** Una combinazione canale/area che ha almeno un volantino della GDO. */
export interface RigaCombinazioneVolantini {
  id_canale: string;
  id_area: string;
}

export interface IConsultazionePuntiVenditaRepository {
  /** Punti vendita della GDO, per nome. */
  elencaDellaGdo(idGdo: string): Promise<RigaPuntoVenditaConsultazione[]>;
  /** Il punto vendita, solo se e' della GDO; altrimenti null. */
  trovaDellaGdo(idGdo: string, idPuntoVendita: string): Promise<RigaPuntoVenditaConsultazione | null>;
  /** Per ogni PV della GDO con una storia: volantini per anno e canale. */
  storiaInElenco(idGdo: string): Promise<RigaStoriaInElenco[]>;
  /**
   * I PV della GDO che hanno cambiato insegna, con la regola delle insegne nel tempo della scheda
   * (storiaPuntoVendita.insegneNelTempo): solo i volantini dell'area del PV, l'insegna di ogni
   * edizione (quella del PV se c'e'), almeno due insegne con MINIMO_EDIZIONI_INSEGNA edizioni di seguito.
   */
  puntiVenditaConCambioInsegna(idGdo: string): Promise<string[]>;
  /**
   * Per ogni PV della GDO che compare in almeno un volantino della sua combinazione attuale con la
   * lista registrata: quanti di quei volantini sono usciti dal giorno `dal` (e dalla sua prima
   * comparsa) in poi, in quanti di questi c'e' e se manca dal piu' recente di tutti. Con la regola
   * delle assenze della scheda (PuntiVenditaVolantinoRepository.volantiniSenzaPuntoVendita).
   */
  assenzeInElenco(idGdo: string, dal: string): Promise<RigaAssenzeInElenco[]>;
  /**
   * Le combinazioni canale/area dei volantini della GDO, nello storico e in produzione: kit di
   * formato volantino non eliminati di promo non eliminate, in qualunque altro stato.
   */
  combinazioniDeiVolantini(idGdo: string): Promise<RigaCombinazioneVolantini[]>;
}

const SELEZIONE = `
  SELECT pv.id_puntivendita AS id,
         pv.nome_puntivendita AS nome,
         pv.ragionesociale_puntivendita AS ragione_sociale,
         pv.indirizzo_puntivendita AS indirizzo,
         pv.cap_puntivendita AS cap,
         pv.citta_puntivendita AS citta,
         pv.provincia_puntivendita AS provincia,
         pv.regione_puntivendita AS regione,
         pv.telefono_puntivendita AS telefono,
         CASE WHEN jsonb_typeof(pv.meta_puntivendita) = 'object'
           THEN pv.meta_puntivendita - '${CHIAVE_RETTIFICHE_VOLANTINI}' END AS meta,
         pv.lat_puntivendita AS lat,
         pv.lon_puntivendita AS lon,
         c.id_canali AS id_canale,
         c.nome_canali AS nome_canale,
         c.codice_canali AS codice_canale,
         a.id_aree AS id_area,
         a.nome_aree AS nome_area,
         a.codice_aree AS codice_area
    FROM punti_vendita pv
    LEFT JOIN combinazione_canale_area cca ON cca.id_combinazione_canale_area = pv.id_combinazione_canale_area_puntivendita
    LEFT JOIN canali c ON c.id_canali = cca.id_canale_combinazione_canale_area
    LEFT JOIN aree a ON a.id_aree = cca.id_area_combinazione_canale_area
   WHERE pv.id_gdo_puntivendita = :idGdo`;

export class ConsultazionePuntiVenditaRepository implements IConsultazionePuntiVenditaRepository {
  async elencaDellaGdo(idGdo: string): Promise<RigaPuntoVenditaConsultazione[]> {
    return sequelize.query<RigaPuntoVenditaConsultazione>(
      `${SELEZIONE} ORDER BY pv.nome_puntivendita, pv.id_puntivendita`,
      { replacements: { idGdo }, type: QueryTypes.SELECT }
    );
  }

  async trovaDellaGdo(idGdo: string, idPuntoVendita: string): Promise<RigaPuntoVenditaConsultazione | null> {
    const righe = await sequelize.query<RigaPuntoVenditaConsultazione>(
      `${SELEZIONE} AND pv.id_puntivendita = :idPuntoVendita`,
      { replacements: { idGdo, idPuntoVendita }, type: QueryTypes.SELECT }
    );
    return righe[0] ?? null;
  }

  async storiaInElenco(idGdo: string): Promise<RigaStoriaInElenco[]> {
    // Un volantino conta una volta per PV anche se il PV compare due volte nella stessa lista
    const righe = await sequelize.query<RigaStoriaInElenco>(
      `SELECT ap.id_punto_vendita, ap.anno, ap.id_canale, MAX(ap.nome_canale) AS nome_canale, COUNT(*)::int AS volantini
         FROM (
           SELECT DISTINCT r.id_punto_vendita::text AS id_punto_vendita, r.id_kit_runtime,
                  substr(${DATA_EDIZIONE}, 1, 4)::int AS anno,
                  k.id_canale::text AS id_canale, COALESCE(c.nome_canali, k.nome_canale, '') AS nome_canale
             FROM punti_vendita_volantino r
             JOIN runtime_kit k ON k.id = r.id_kit_runtime
             JOIN promo p ON p.id_promo = k.id_promo
             LEFT JOIN canali c ON c.id_canali = k.id_canale
            WHERE r.id_gdo = :idGdo AND r.id_punto_vendita IS NOT NULL AND ${KIT_VALIDI} AND ${presenzaNonRettificata('r')}
         ) ap
        GROUP BY ap.id_punto_vendita, ap.anno, ap.id_canale`,
      { replacements: { ...SOSTITUZIONI_FISSE, idGdo }, type: QueryTypes.SELECT }
    );
    return righe.map(riga => ({ ...riga, anno: Number(riga.anno), volantini: Number(riga.volantini) }));
  }

  async puntiVenditaConCambioInsegna(idGdo: string): Promise<string[]> {
    // Isole: la differenza fra la posizione dell'edizione nel PV e nella sua insegna e' costante
    // lungo una sequenza di edizioni di seguito con la stessa insegna
    const righe = await sequelize.query<{ id_punto_vendita: string }>(
      `WITH ap AS (
         SELECT DISTINCT r.id_punto_vendita::text AS id_punto_vendita, k.id AS id_kit, ${DATA_EDIZIONE} AS data,
                k.id_canale::text AS id_canale, cca.id_canale_combinazione_canale_area::text AS canale_pv
           FROM punti_vendita_volantino r
           JOIN runtime_kit k ON k.id = r.id_kit_runtime
           JOIN promo p ON p.id_promo = k.id_promo
           JOIN punti_vendita pv ON pv.id_puntivendita = r.id_punto_vendita
           JOIN combinazione_canale_area cca ON cca.id_combinazione_canale_area = pv.id_combinazione_canale_area_puntivendita
          WHERE r.id_gdo = :idGdo AND r.id_punto_vendita IS NOT NULL AND ${KIT_VALIDI} AND ${presenzaNonRettificata('r')}
            AND k.id_area = cca.id_area_combinazione_canale_area
       ),
       per_insegna AS (
         SELECT id_punto_vendita, data, id_canale, COUNT(*) AS volantini, BOOL_OR(id_canale = canale_pv) AS attuale
           FROM ap GROUP BY id_punto_vendita, data, id_canale
       ),
       edizioni AS (
         SELECT DISTINCT ON (id_punto_vendita, data) id_punto_vendita, data, id_canale
           FROM per_insegna
          ORDER BY id_punto_vendita, data, attuale DESC, volantini DESC, id_canale
       ),
       isole AS (
         SELECT id_punto_vendita, id_canale,
                ROW_NUMBER() OVER (PARTITION BY id_punto_vendita ORDER BY data)
                  - ROW_NUMBER() OVER (PARTITION BY id_punto_vendita, id_canale ORDER BY data) AS isola
           FROM edizioni
       ),
       lunghe AS (
         SELECT id_punto_vendita, id_canale FROM isole
          GROUP BY id_punto_vendita, id_canale, isola HAVING COUNT(*) >= :minimo
       )
       SELECT id_punto_vendita FROM lunghe GROUP BY id_punto_vendita HAVING COUNT(DISTINCT id_canale) > 1`,
      { replacements: { ...SOSTITUZIONI_FISSE, idGdo, minimo: MINIMO_EDIZIONI_INSEGNA }, type: QueryTypes.SELECT }
    );
    return righe.map(riga => riga.id_punto_vendita);
  }

  async assenzeInElenco(idGdo: string, dal: string): Promise<RigaAssenzeInElenco[]> {
    // Le assenze per differenza: i volantini con la lista della combinazione nella finestra meno quelli
    // in cui il PV c'e' (che hanno la lista per forza). La finestra parte da `dal` o dalla prima
    // comparsa del PV: i volantini usciti prima che il negozio comparisse non contano.
    // Misurata su 1,2 milioni di righe e 40.000 kit: circa 360 ms (1,2 s a freddo).
    const righe = await sequelize.query<RigaAssenzeInElenco>(
      `WITH kit_lista AS (
         SELECT k.id, k.id_canale, k.id_area, ${DATA_EDIZIONE} AS data
           FROM runtime_kit k
           JOIN promo p ON p.id_promo = k.id_promo
          WHERE ${KIT_VALIDI}
            AND EXISTS (SELECT 1 FROM punti_vendita_volantino r WHERE r.id_kit_runtime = k.id AND r.id_gdo = :idGdo)
       ),
       ultimi AS (
         SELECT id_canale, id_area, MAX(data) AS ultimo FROM kit_lista GROUP BY id_canale, id_area
       ),
       presenze AS (
         SELECT r.id_punto_vendita, cca.id_canale_combinazione_canale_area AS id_canale, cca.id_area_combinazione_canale_area AS id_area,
                MIN(kl.data) AS prima, MAX(kl.data) AS ultima,
                COUNT(DISTINCT kl.id) FILTER (WHERE kl.data >= :dal) AS presenze
           FROM punti_vendita_volantino r
           JOIN punti_vendita pv ON pv.id_puntivendita = r.id_punto_vendita
           JOIN combinazione_canale_area cca ON cca.id_combinazione_canale_area = pv.id_combinazione_canale_area_puntivendita
           JOIN kit_lista kl ON kl.id = r.id_kit_runtime
          WHERE r.id_gdo = :idGdo AND r.id_punto_vendita IS NOT NULL AND ${presenzaNonRettificata('r')}
            AND kl.id_canale = cca.id_canale_combinazione_canale_area AND kl.id_area = cca.id_area_combinazione_canale_area
          GROUP BY r.id_punto_vendita, cca.id_canale_combinazione_canale_area, cca.id_area_combinazione_canale_area
       ),
       nella_finestra AS (
         SELECT pr.id_punto_vendita, COUNT(kl.id) AS volantini
           FROM presenze pr
           JOIN kit_lista kl ON kl.id_canale = pr.id_canale AND kl.id_area = pr.id_area AND kl.data >= GREATEST(:dal, pr.prima)
          GROUP BY pr.id_punto_vendita
       )
       SELECT pr.id_punto_vendita::text AS id_punto_vendita, COALESCE(f.volantini, 0)::int AS volantini, pr.presenze::int AS presenze,
              (u.ultimo > pr.ultima) AS assente_ultimo
         FROM presenze pr
         JOIN ultimi u ON u.id_canale = pr.id_canale AND u.id_area = pr.id_area
         LEFT JOIN nella_finestra f ON f.id_punto_vendita = pr.id_punto_vendita`,
      { replacements: { ...SOSTITUZIONI_FISSE, idGdo, dal }, type: QueryTypes.SELECT }
    );
    return righe.map(riga => ({ ...riga, volantini: Number(riga.volantini), presenze: Number(riga.presenze), assente_ultimo: Boolean(riga.assente_ultimo) }));
  }

  async combinazioniDeiVolantini(idGdo: string): Promise<RigaCombinazioneVolantini[]> {
    // Misurata su 40.000 kit: circa 30 ms (indici promo_gdo_stato e runtime_kit_id_formato)
    return sequelize.query<RigaCombinazioneVolantini>(
      `SELECT DISTINCT k.id_canale::text AS id_canale, k.id_area::text AS id_area
         FROM runtime_kit k
         JOIN promo p ON p.id_promo = k.id_promo
         JOIN formati fo ON fo.id_formati = k.id_formato
        WHERE p.gdo = :idGdo AND ${KIT_VALIDI} AND fo.tipo_lavorazione_formati = :tipoVolantino`,
      { replacements: { ...SOSTITUZIONI_FISSE, idGdo, tipoVolantino: TIPO_LAVORAZIONE.VOLANTINO }, type: QueryTypes.SELECT }
    );
  }
}
