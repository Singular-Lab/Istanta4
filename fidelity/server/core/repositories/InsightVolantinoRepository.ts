import { QueryTypes, type Transaction } from 'sequelize';
import { STATI_PROMO_CONSULTABILI } from '../../../lib/consultazione/periodi';
import { STATO_LAVORAZIONE_KIT_RUNTIME, TIPO_KIT_DESIGN, TIPO_LAVORAZIONE } from '../../../lib/enums';
import type { PdfVolantino } from '../../../lib/insightVolantino/tipi';
import type { ImportStorico } from '../../../lib/types';
import type { AmbitoGdo } from '../accessi/contestoAccesso';
import { sequelize } from '../db';
import type { IntervalloDate, VolantinoLetto } from '../utils/catalogoDatiApi';
import type { RigaReferenza } from '../utils/referenzaStampata';
import { condizioneAmbitoGdo, condizioniFiltriKit, condizioniKit, NOME_AREA, NOME_CANALE } from './MaterialiRepository';
import { DATA_EDIZIONE, PDF_VOLANTINO, SOSTITUZIONI_FISSE } from './PuntiVenditaVolantinoRepository';

/**
 * Letture degli insight del volantino (lib/insightVolantino/tipi.ts), in SQL con le sostituzioni
 * come le altre letture dei volantini e con gli stessi frammenti: data dell'edizione, PDF del
 * volantino, nomi di area e canale, GDO della promo.
 *
 * Il kit si legge solo nella GDO della richiesta: per chi non la vede e' come se non esistesse.
 * Non si filtra sullo stato del kit ne' sul formato: gli insight si aprono anche dai link della
 * Dashboard e dalla storia dei punti vendita, che portano a kit non ancora pubblicati.
 */

/** Il kit di cui si leggono gli insight, con promo, area, canale e GDO. */
export interface KitInsight {
  id: string;
  titolo: string;
  idPromo: string;
  nomePromo: string | null;
  idArea: string;
  idCanale: string;
  area: string;
  canale: string;
  validitaDal: string | null;
  validitaAl: string | null;
  /** DATA_EDIZIONE YYYY-MM-DD */
  data: string;
  storico: boolean;
  importStorico: ImportStorico | null;
  gdo: string | null;
}

type Sostituzioni = Record<string, unknown>;

/** Gli id dei kit sono UUID: qualunque altro testo non e' un kit (e in SQL farebbe fallire il cast). */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const giorno = (colonna: string) => `to_char(${colonna} AT TIME ZONE :fuso, 'YYYY-MM-DD')`;

async function seleziona<T extends object>(sql: string, sostituzioni: Sostituzioni = {}, transaction?: Transaction): Promise<T[]> {
  return sequelize.query<T>(sql, {
    replacements: { ...SOSTITUZIONI_FISSE, ...sostituzioni },
    type: QueryTypes.SELECT,
    ...(transaction ? { transaction } : {}),
  });
}

interface RigaKit {
  id: string;
  titolo: string;
  id_promo: string;
  nome_promo: string | null;
  id_area: string;
  id_canale: string;
  area: string;
  canale: string;
  validita_dal: string | null;
  validita_al: string | null;
  data: string;
  storico: boolean;
  import_storico: ImportStorico | null;
  gdo: string | null;
}

const COLONNE_KIT = `k.id::text AS id, k.titolo, k.id_promo::text AS id_promo, p.nome_promo,
            k.id_area::text AS id_area, k.id_canale::text AS id_canale,
            ${NOME_AREA} AS area, ${NOME_CANALE} AS canale,
            ${giorno('p.validita_dal')} AS validita_dal, ${giorno('p.validita_al')} AS validita_al,
            ${DATA_EDIZIONE} AS data,
            (jsonb_typeof(k.import_storico) = 'object') IS TRUE AS storico,
            CASE WHEN jsonb_typeof(k.import_storico) = 'object' THEN k.import_storico END AS import_storico,
            p.gdo::text AS gdo`;

const kitDa = (riga: RigaKit): KitInsight => ({
  id: riga.id,
  titolo: riga.titolo,
  idPromo: riga.id_promo,
  nomePromo: riga.nome_promo ?? null,
  idArea: riga.id_area,
  idCanale: riga.id_canale,
  area: riga.area ?? '',
  canale: riga.canale ?? '',
  validitaDal: riga.validita_dal ?? null,
  validitaAl: riga.validita_al ?? null,
  data: riga.data,
  storico: riga.storico === true,
  importStorico: riga.import_storico ?? null,
  gdo: riga.gdo ?? null,
});

/**
 * I kit della GDO dell'ambito in una sola lettura, per id (maiuscole come nel database).
 * Un id che non e' un UUID, o di un'altra GDO, non compare: come per kitNellAmbito.
 */
export async function kitNeiAmbito(idKit: readonly string[], ambito: AmbitoGdo): Promise<Map<string, KitInsight>> {
  const ids = [...new Set(idKit.filter(id => UUID.test(id)))];
  if (ids.length === 0) return new Map();
  const sostituzioni: Sostituzioni = { idKit: ids };
  const condizioni = ['k.id IN (:idKit)'];
  const gdo = condizioneAmbitoGdo(ambito, sostituzioni);
  if (gdo) condizioni.push(gdo);

  const righe = await seleziona<RigaKit>(
    `SELECT ${COLONNE_KIT}
     FROM runtime_kit k
     JOIN promo p ON p.id_promo = k.id_promo
     LEFT JOIN aree a ON a.id_aree = k.id_area
     LEFT JOIN canali c ON c.id_canali = k.id_canale
     WHERE ${condizioni.join(' AND ')}`,
    sostituzioni
  );
  return new Map(righe.map(riga => [riga.id, kitDa(riga)]));
}

/** Il kit, se esiste ed e' della GDO dell'ambito; null altrimenti, senza dire quale dei due. */
export async function kitNellAmbito(idKit: string, ambito: AmbitoGdo): Promise<KitInsight | null> {
  if (!UUID.test(idKit)) return null;
  const sostituzioni: Sostituzioni = { idKit };
  const condizioni = ['k.id = :idKit'];
  const gdo = condizioneAmbitoGdo(ambito, sostituzioni);
  if (gdo) condizioni.push(gdo);

  const [riga] = await seleziona<RigaKit>(
    `SELECT ${COLONNE_KIT}
     FROM runtime_kit k
     JOIN promo p ON p.id_promo = k.id_promo
     LEFT JOIN aree a ON a.id_aree = k.id_area
     LEFT JOIN canali c ON c.id_canali = k.id_canale
     WHERE ${condizioni.join(' AND ')}
     LIMIT 1`,
    sostituzioni
  );
  return riga ? kitDa(riga) : null;
}

/**
 * Il PDF del volantino in Olimpo, scelto come nella storia dei punti vendita (PDF_VOLANTINO): il
 * primo file dell'export VOL che sta su Olimpo, meglio se PDF. pagine e' 0 quando il file non lo
 * dice: chi lo usa ripiega sulle pagine del volantino.
 */
export async function pdfDelKit(idKit: string): Promise<PdfVolantino | null> {
  if (!UUID.test(idKit)) return null;
  const [riga] = await seleziona<{ id_olimpo_cloud: string | null; pages: number | string | null }>(
    `SELECT vol.id_olimpo_cloud, vol.pages
     FROM runtime_kit k
     ${PDF_VOLANTINO}
     WHERE k.id = :idKit`,
    { idKit }
  );
  if (!riga?.id_olimpo_cloud) return null;
  const pagine = Number(riga.pages);
  return { idOlimpoCloud: riga.id_olimpo_cloud, pagine: Number.isInteger(pagine) && pagine > 0 ? pagine : 0 };
}

/** Il PDF del volantino di piu' kit in una sola lettura, scelto come pdfDelKit. */
export async function pdfDeiKit(idKit: readonly string[], transaction?: Transaction): Promise<Map<string, PdfVolantino>> {
  const ids = [...new Set(idKit.filter(id => UUID.test(id)))];
  if (ids.length === 0) return new Map();
  const righe = await seleziona<{ id: string; id_olimpo_cloud: string | null; pages: number | string | null }>(
    `SELECT k.id::text AS id, vol.id_olimpo_cloud, vol.pages
     FROM runtime_kit k
     ${PDF_VOLANTINO}
     WHERE k.id IN (:idKit)`,
    { idKit: ids },
    transaction
  );
  const pdf = new Map<string, PdfVolantino>();
  for (const riga of righe) {
    if (!riga.id_olimpo_cloud) continue;
    const pagine = Number(riga.pages);
    pdf.set(riga.id, { idOlimpoCloud: riga.id_olimpo_cloud, pagine: Number.isInteger(pagine) && pagine > 0 ? pagine : 0 });
  }
  return pdf;
}

/**
 * La versione delle referenze di ogni kit, in una sola lettura senza portare le righe: numero e
 * ultima modifica. Cambia quando una referenza nasce, sparisce o viene modificata; serve a
 * riconoscere un risultato in cache ancora valido. Un kit senza referenze vale "0".
 */
export async function versioniRigheDeiKit(idKit: readonly string[], transaction?: Transaction): Promise<Map<string, string>> {
  const ids = [...new Set(idKit.filter(id => UUID.test(id)))];
  if (ids.length === 0) return new Map();
  const righe = await seleziona<{ id: string; righe: number | string; ultima: string | null }>(
    `SELECT r.id_runtime_kit::text AS id, COUNT(*)::int AS righe,
            to_char(MAX(r."updatedAt") AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS ultima
     FROM referenze r
     WHERE r.id_runtime_kit IN (:idKit)
     GROUP BY r.id_runtime_kit`,
    { idKit: ids },
    transaction
  );
  const versioni = new Map<string, string>(ids.map(id => [id.toLowerCase(), '0']));
  for (const riga of righe) versioni.set(riga.id.toLowerCase(), `${riga.righe}@${riga.ultima ?? ''}`);
  return versioni;
}

/**
 * Le referenze del kit per pagina e posizione, poi per creazione: l'ordine conta, perche' la prima
 * riga di un box e' la pilota (boxDelKit). Tutte le colonne: i campi della config degli insight
 * (dataMapping.referenzaFields) possono indicarne una qualunque.
 */
export async function righeDelKit(idKit: string): Promise<RigaReferenza[]> {
  if (!UUID.test(idKit)) return [];
  return seleziona<RigaReferenza>(
    `SELECT r.*
     FROM referenze r
     WHERE r.id_runtime_kit = :idKit
     ORDER BY r.pag NULLS LAST, r.y NULLS LAST, r.x NULLS LAST, r."createdAt", r.id`,
    { idKit }
  );
}

/**
 * I campi dei data_fields in cui le fonti scrivono l'EAN della referenza (referenzaStampata.ts, EAN): gli
 * stessi che legge la funzione ean_della_referenza (migrazione 0028).
 */
const CAMPI_EAN = ['ean_referenza', 'Referenza.Ean', 'ean'] as const;

/**
 * La referenza (con questo alias) ha l'EAN :ean fra i numeri dei suoi campi EAN o degli elementi del suo gruppo
 * (funzione ean_della_referenza, migrazione 0028): la ricerca usa l'indice idx_referenze_ean (migrazione 0029)
 * invece di scorrere tutte le referenze. Un EAN dentro un campo con piu' EAN uniti si trova, dentro un numero
 * piu' lungo no: l'EAN esatto del prodotto lo confronta comunque chi legge i box.
 */
const conEan = (alias: string): string =>
  `public.ean_della_referenza(${alias}.data_fields, ${alias}.group_elements) @> ARRAY[:ean]::text[]`;

/**
 * Le righe dei box che contengono una referenza con l'EAN, per ogni kit, in una sola lettura (conEan,
 * sull'indice): di ogni riga con l'EAN tutte le righe del suo kit con lo stesso codice box nella stessa pagina,
 * cioe' quelle da cui boxDelKit compone il suo box (anche un altro box con lo stesso codice nella stessa
 * pagina: chi legge tiene solo i box con l'EAN). Per kit nell'ordine di righeDelKit, perche' la prima riga di
 * un box e' la pilota. Un kit senza l'EAN non compare.
 */
export async function righeDeiBoxConEan(idKit: readonly string[], ean: string): Promise<Map<string, RigaReferenza[]>> {
  const ids = [...new Set(idKit.filter(id => UUID.test(id)))];
  if (ids.length === 0 || !/^\d+$/.test(ean)) return new Map();
  const righe = await seleziona<RigaReferenza & { id_runtime_kit: string }>(
    `SELECT r.*
     FROM referenze r
     JOIN (
       SELECT DISTINCT e.id_runtime_kit, e.codice_box, e.pag
       FROM referenze e
       WHERE e.id_runtime_kit IN (:idKit) AND ${conEan('e')}
     ) b ON b.id_runtime_kit = r.id_runtime_kit AND b.codice_box = r.codice_box AND b.pag IS NOT DISTINCT FROM r.pag
     ORDER BY r.id_runtime_kit, r.pag NULLS LAST, r.y NULLS LAST, r.x NULLS LAST, r."createdAt", r.id`,
    { idKit: ids, ean }
  );
  const perKit = new Map<string, RigaReferenza[]>();
  for (const riga of righe) {
    const chiave = String(riga.id_runtime_kit).toLowerCase();
    const delKit = perKit.get(chiave);
    if (delKit) delKit.push(riga);
    else perKit.set(chiave, [riga]);
  }
  return perKit;
}

/**
 * I volantini pubblicati della GDO, di ogni periodo della consultazione (attivi, prossimi, storico), con le
 * stesse regole della vista Volantini, la cui promozione tocca l'intervallo e che hanno una referenza con
 * l'EAN: nei campi EAN della referenza pilota o in un elemento del suo gruppo, anche in un campo con piu' EAN
 * uniti (conEan, sull'indice). L'EAN esatto del prodotto lo confronta chi legge i box. L'EAN arriva gia'
 * controllato (solo cifre).
 */
export async function volantiniConEan(idGdo: string, ean: string, intervallo: IntervalloDate): Promise<VolantinoLetto[]> {
  if (!/^\d+$/.test(ean)) return [];
  const sostituzioni: Sostituzioni = { ean, tipoManuale: TIPO_KIT_DESIGN.MANUALE };
  const condizioni = [
    ...condizioniKit({
      statiPromo: STATI_PROMO_CONSULTABILI,
      statiKit: [STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO],
      tipoLavorazione: TIPO_LAVORAZIONE.VOLANTINO,
      ambitoGdo: { idGdo },
    }, sostituzioni),
    ...condizioniFiltriKit({ validita: { dal: intervallo.dal ?? undefined, al: intervallo.al ?? undefined } }, sostituzioni),
    `EXISTS (SELECT 1 FROM referenze r WHERE r.id_runtime_kit = k.id AND ${conEan('r')})`,
  ];
  const righe = await seleziona<{
    id: string; titolo: string; id_promo: string; nome_promo: string | null; stato_promo: string | null;
    validita_dal: string | null; validita_al: string | null; id_area: string | null; area: string | null; id_canale: string | null; canale: string | null;
  }>(
    `SELECT k.id::text AS id, k.titolo, k.id_promo::text AS id_promo, p.nome_promo, p.stato::text AS stato_promo,
            ${giorno('p.validita_dal')} AS validita_dal, ${giorno('p.validita_al')} AS validita_al,
            k.id_area::text AS id_area, NULLIF(${NOME_AREA}, '') AS area,
            k.id_canale::text AS id_canale, NULLIF(${NOME_CANALE}, '') AS canale
     FROM runtime_kit k
     JOIN promo p ON p.id_promo = k.id_promo
     JOIN formati fo ON fo.id_formati = k.id_formato
     LEFT JOIN aree a ON a.id_aree = k.id_area
     LEFT JOIN canali c ON c.id_canali = k.id_canale
     WHERE ${condizioni.join(' AND ')}
     ORDER BY p.validita_dal NULLS LAST, k.titolo, k.id`,
    sostituzioni
  );
  return righe.map(r => ({
    id: r.id,
    titolo: r.titolo,
    idPromo: r.id_promo,
    nomePromo: r.nome_promo ?? null,
    statoPromo: r.stato_promo ?? null,
    validitaDal: r.validita_dal ?? null,
    validitaAl: r.validita_al ?? null,
    idArea: r.id_area ?? null,
    area: r.area ?? null,
    idCanale: r.id_canale ?? null,
    canale: r.canale ?? null,
  }));
}

/**
 * La foto di un EAN nei volantini pubblicati della GDO, di ogni periodo: il guid Olimpo della prima foto della
 * referenza piu' recente (per inizio della promozione) in cui l'EAN e' il prodotto principale della riga e la
 * riga ha una foto. Serve alla storia di una referenza quando, in un box, l'EAN e' una variante raggruppata
 * senza foto sua (spec api-per-gdo, "Storia di una referenza per EAN"). L'EAN esatto: anche dentro un campo
 * con piu' EAN uniti ("8033281161575_8033281162091"), mai dentro un numero piu' lungo. Null se non c'e'.
 */
export async function fotoDellEan(idGdo: string, ean: string): Promise<string | null> {
  if (!/^\d+$/.test(ean)) return null;
  // L'indice trova le referenze con l'EAN (conEan); poi solo quelle in cui e' il prodotto principale della riga
  const sostituzioni: Sostituzioni = { ean, eanEsatto: `(^|[^0-9])${ean}([^0-9]|$)`, tipoManuale: TIPO_KIT_DESIGN.MANUALE };
  const condizioni = condizioniKit({
    statiPromo: STATI_PROMO_CONSULTABILI,
    statiKit: [STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO],
    tipoLavorazione: TIPO_LAVORAZIONE.VOLANTINO,
    ambitoGdo: { idGdo },
  }, sostituzioni);
  const righe = await seleziona<{ guid: string }>(
    `SELECT foto.guid
     FROM runtime_kit k
     JOIN promo p ON p.id_promo = k.id_promo
     JOIN formati fo ON fo.id_formati = k.id_formato
     JOIN referenze r ON r.id_runtime_kit = k.id
     CROSS JOIN LATERAL (
       SELECT btrim(f) AS guid FROM unnest(r.foto) WITH ORDINALITY AS u(f, n)
       WHERE btrim(f) <> '' ORDER BY n LIMIT 1
     ) foto
     WHERE ${condizioni.join(' AND ')}
       AND ${conEan('r')}
       AND (${CAMPI_EAN.map(campo => `r.data_fields ->> '${campo}' ~ :eanEsatto`).join(' OR ')})
     ORDER BY p.validita_dal DESC NULLS LAST, k.id, r.id
     LIMIT 1`,
    sostituzioni
  );
  return righe[0]?.guid ?? null;
}
