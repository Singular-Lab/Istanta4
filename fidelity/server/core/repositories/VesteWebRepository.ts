import { QueryTypes, type Transaction } from 'sequelize';
import { MEMBRI_MINIMI_PROXY } from '../../../lib/areeCanali/proxy';
import { isUuid } from '../../../lib/sitoWeb/percorsi';
import { VERSIONE_LETTORE, type ElementiPagina, type GraficaConosciuta, type LetturaVeste, type StatoVeste } from '../../../lib/sitoWeb/veste/tipi';
import { sequelize } from '../db/SequelizeConnector';
import type { EstrattoVeste } from '../http/olimpoVeste';
import type { ContenutoImmagineVeste, GraficheDellaGdo, VestiDeiKit, VolantinoConPdf } from '../interfaces/IVesteService';
import { ImmagineDellaVeste } from '../models/immagini_veste';
import { KIT_VALIDI, PDF_VOLANTINO, SOSTITUZIONI_FISSE } from './PuntiVenditaVolantinoRepository';

/**
 * La veste letta dai PDF nel database (vesti_web, immagini_veste, grafiche_web). Le regole stanno in
 * services/sitoWeb/veste. Gli id dei kit sono in minuscolo.
 *
 * Una lettura dura anche qualche minuto e non tiene aperta una transazione: chi la fa ha una presa
 * (presa_il), la rinnova mentre va avanti e scrive l'esito solo se ce l'ha ancora.
 */

/** Senza rinnovo da tanto, chi leggeva si e' fermato: piu' lungo della chiamata piu' lunga a Olimpo. */
const SCADENZA_PRESA_MS = 5 * 60_000;

/** Le letture restano per tutto questo tempo dopo la fine della promozione. */
const GIORNI_DI_CONSERVAZIONE = 90;
/** Quelle di un PDF sostituito, gia' superate da un'altra dello stesso kit, molto meno. */
const GIORNI_LETTURE_SUPERATE = 7;

/** Un volantino da leggere, preso da questo processo. */
export interface Presa extends VolantinoConPdf {
  /** I tentativi gia' falliti, compresi quelli interrotti da un processo caduto. */
  tentativi: number;
  /** Perche' l'ultima volta non si e' letto; null se non si era fermato niente. */
  motivo: string | null;
  presaIl: Date;
}

export type NuovaGrafica = Pick<GraficaConosciuta, 'id' | 'ruolo' | 'segni' | 'testo'> & {
  improntaImmagine: string;
  /** Null: non confermata. */
  confermataDa: string | null;
};

/** Cio' che una lettura riuscita lascia nel database, tutto insieme. */
export interface LetturaDaSalvare {
  lettura: LetturaVeste;
  copertina: ElementiPagina;
  nuoveImmagini: readonly EstrattoVeste[];
  nuoveGrafiche: readonly NuovaGrafica[];
}

/** La certezza sta nella lettura: lo stato della riga cambia mentre il volantino si rilegge. */
export const isCerta = ({ titolo }: LetturaVeste): boolean => titolo !== null && titolo.dubbi.length === 0;

/** Le impronte di tutte le immagini di una lettura (vesti_web.immagini). */
const immaginiDi = ({ titolo, fondo, capitoli }: LetturaVeste): string[] =>
  [...new Set([titolo?.immagine, fondo.scena, ...capitoli.map(({ testata }) => testata?.immagine)].flatMap(immagine => immagine?.impronta ?? []))];

// ─── Letture per sito e regia ───────────────────────────────────────

/**
 * Finche' la lettura del PDF chiesto manca, vale quella di un altro PDF dello stesso kit che e' andato sul sito,
 * il piu' recente: un PDF riesportato e mai pubblicato non lo ha visto nessuno. Il contenuto delle edizioni
 * pesa, e si guarda solo in quel caso.
 */
const RIPIEGO = `
  SELECT v.impronta_pdf, v.lettura, v.copertina
  FROM vesti_web v
  CROSS JOIN LATERAL (
    SELECT e.versione FROM edizioni_web e
    WHERE e.id_runtime_kit = v.id_runtime_kit AND e.contenuto ->> 'improntaPdf' = v.impronta_pdf
    ORDER BY e.versione DESC
    LIMIT 1
  ) edizione
  WHERE mia.lettura IS NULL AND v.id_runtime_kit = chiesto.id AND v.lettura IS NOT NULL
  ORDER BY edizione.versione DESC
  LIMIT 1`;

export const vestiDeiKit: VestiDeiKit = async (volantini, { conCopertina = false } = {}) => {
  const chiesti = volantini.filter(({ idKit }) => isUuid(idKit));
  if (chiesti.length === 0) return new Map();
  const righe = await sequelize.query<{
    idKit: string; stato: StatoVeste | null; motivo: string | null; improntaPdf: string | null; lettura: LetturaVeste; copertina: ElementiPagina | null;
  }>(
    `SELECT chiesto.id::text AS "idKit", mia.stato, mia.motivo,
            CASE WHEN mia.lettura IS NULL THEN ripiego.impronta_pdf ELSE mia.impronta_pdf END AS "improntaPdf",
            COALESCE(mia.lettura, ripiego.lettura) AS lettura,
            ${conCopertina ? 'CASE WHEN mia.lettura IS NULL THEN ripiego.copertina ELSE mia.copertina END' : 'NULL::jsonb'} AS copertina
     FROM unnest(ARRAY[:idKit]::uuid[], ARRAY[:impronte]::text[]) AS chiesto(id, impronta)
     LEFT JOIN vesti_web mia ON mia.id_runtime_kit = chiesto.id AND mia.impronta_pdf = chiesto.impronta
     LEFT JOIN LATERAL (${RIPIEGO}
     ) ripiego ON TRUE
     WHERE EXISTS (SELECT 1 FROM vesti_web v WHERE v.id_runtime_kit = chiesto.id)`,
    { type: QueryTypes.SELECT, replacements: { idKit: chiesti.map(({ idKit }) => idKit), impronte: chiesti.map(({ improntaPdf }) => improntaPdf) } }
  );
  return new Map(righe.map(({ idKit, stato, motivo, improntaPdf, lettura, copertina }) => [idKit, {
    stato: stato ?? 'da-leggere',
    motivo,
    letta: improntaPdf === null ? null : { certa: isCerta(lettura), lettura, copertina, improntaPdf },
  }]));
};

/** Le confermate per prime, dalla piu' recente. */
export const graficheDellaGdo: GraficheDellaGdo = async (idGdo, id) => {
  const ids = id?.filter(isUuid);
  if (ids?.length === 0) return [];
  const righe = await sequelize.query<Omit<GraficaConosciuta, 'immagine'> & { impronta: string | null; larghezza: number; altezza: number }>(
    `SELECT g.id::text AS id, g.ruolo, g.segni, g.testo, g.confermata_il IS NOT NULL AS confermata, i.impronta, i.larghezza, i.altezza
     FROM grafiche_web g
     LEFT JOIN immagini_veste i ON i.id_gdo = g.id_gdo AND i.impronta = g.impronta_immagine
     WHERE g.id_gdo = :idGdo ${ids ? 'AND g.id IN (:ids)' : ''}
     ORDER BY g.confermata_il DESC NULLS LAST, g.creata_il DESC, g.id`,
    { type: QueryTypes.SELECT, replacements: { idGdo, ids } }
  );
  return righe.map(({ impronta, larghezza, altezza, ...grafica }) => ({
    ...grafica, immagine: impronta === null ? null : { impronta, larghezza, altezza },
  }));
};

export const contenutoImmagineVeste: ContenutoImmagineVeste = async (idGdo, impronta) =>
  (await ImmagineDellaVeste.findOne({ attributes: ['contenuto'], where: { id_gdo: idGdo, impronta }, raw: true }))?.contenuto ?? null;

// ─── La coda ────────────────────────────────────────────────────────

const presaScaduta = (riga: string): string => `${riga}.presa_il < now() - CAST(:scadenza AS interval)`;

/** Una riga che si puo' prendere: da leggere, di un lettore vecchio, o lasciata a meta' da un processo caduto. */
const daLeggere = (riga: string): string => `(CASE WHEN ${riga}.stato = 'in-lettura' THEN ${presaScaduta(riga)}
  ELSE (${riga}.stato = 'da-leggere' OR ${riga}.versione_lettore < :versione) AND (${riga}.riprova_dal IS NULL OR ${riga}.riprova_dal <= now()) END)`;

/** improntaDelPdf (offerteWeb.ts) in SQL: la coda si cerca senza portare qui tutti i kit. */
const IMPRONTA_PDF = `left(encode(sha256(convert_to(vol.id_olimpo_cloud, 'UTF8')), 'hex'), 16)`;

const ULTIMO_GIORNO = '(p.validita_al AT TIME ZONE :fuso)::date';

/**
 * Il prossimo volantino da leggere, gia' preso; null se non ce n'e' o se una lettura e' in corso. Sono i kit
 * attivi con il loro PDF, anche non pubblicati, di una promozione non finita: non quelli dello storico, ne'
 * quelli di un'insegna o di un'area che ne raccoglie altre, che sul sito non vanno. Con due processi insieme
 * lo prende uno solo: l'altro trova la riga gia' presa.
 *
 * `soloRichiesti`: solo quelli messi in coda da chiediLettura, anche finiti o dello storico.
 */
export async function prendiProssimo(idGdo: string, oggi: string, soloRichiesti = false): Promise<Presa | null> {
  const [presa] = await sequelize.query<Presa>(
    `INSERT INTO vesti_web AS v (id_runtime_kit, impronta_pdf, id_gdo, stato, versione_lettore, presa_il)
     SELECT scelto.id, scelto.impronta, CAST(:idGdo AS uuid), 'in-lettura', :versione, date_trunc('milliseconds', now())
     FROM (
       SELECT k.id, ${IMPRONTA_PDF} AS impronta
       FROM runtime_kit k
       JOIN promo p ON p.id_promo = k.id_promo
       JOIN canali c ON c.id_canali = k.id_canale AND c.id_gdo_canali = :idGdo AND cardinality(c.membri_canali) < :membriProxy
       JOIN aree a ON a.id_aree = k.id_area AND a.id_gdo_aree = :idGdo AND cardinality(a.membri_aree) < :membriProxy
       ${PDF_VOLANTINO}
       LEFT JOIN vesti_web gia ON gia.id_runtime_kit = k.id AND gia.impronta_pdf = ${IMPRONTA_PDF}
       WHERE ${KIT_VALIDI} AND k.stato::text = 'ATTIVO' AND vol.id_olimpo_cloud IS NOT NULL
         AND ${soloRichiesti
           ? daLeggere('gia')
           : `${ULTIMO_GIORNO} >= CAST(:oggi AS date) AND (jsonb_typeof(k.import_storico) = 'object') IS NOT TRUE
         AND (gia.id_runtime_kit IS NULL OR ${daLeggere('gia')})`}
         AND NOT EXISTS (SELECT 1 FROM vesti_web x WHERE x.stato = 'in-lettura' AND NOT (${presaScaduta('x')}))
       ORDER BY (gia.lettura IS NOT NULL), p.validita_dal, k.id
       LIMIT 1
     ) scelto
     ON CONFLICT (id_runtime_kit, impronta_pdf) DO UPDATE SET
       stato = 'in-lettura', presa_il = EXCLUDED.presa_il, versione_lettore = EXCLUDED.versione_lettore, riprova_dal = NULL,
       tentativi = CASE WHEN v.versione_lettore < :versione THEN 0
                        WHEN v.stato = 'in-lettura' THEN v.tentativi + 1
                        ELSE v.tentativi END
     WHERE ${daLeggere('v')}
     RETURNING v.id_runtime_kit::text AS "idKit", v.impronta_pdf AS "improntaPdf", v.tentativi, v.motivo, v.presa_il AS "presaIl"`,
    {
      type: QueryTypes.SELECT,
      replacements: {
        ...SOSTITUZIONI_FISSE, idGdo, oggi, versione: VERSIONE_LETTORE, membriProxy: MEMBRI_MINIMI_PROXY, scadenza: `${SCADENZA_PRESA_MS} milliseconds`,
      },
    }
  );
  return presa ?? null;
}

/** Mette il volantino fra quelli da leggere, se non c'e' mai stato. */
export async function chiediLettura(idGdo: string, { idKit, improntaPdf }: VolantinoConPdf): Promise<void> {
  await sequelize.query(
    `INSERT INTO vesti_web (id_runtime_kit, impronta_pdf, id_gdo) VALUES (:idKit, :improntaPdf, :idGdo) ON CONFLICT DO NOTHING`,
    { type: QueryTypes.INSERT, replacements: { idGdo, idKit, improntaPdf } }
  );
}

/** La riga, solo se la presa e' ancora questa. */
const PRESA_VALIDA = `id_runtime_kit = :idKit AND impronta_pdf = :improntaPdf AND stato = 'in-lettura' AND presa_il = :presaIl`;

/** Allunga la presa; null se non c'e' piu' (il volantino e' tornato da leggere, o il kit non esiste piu'). */
export async function rinnovaPresa(presa: Presa): Promise<Presa | null> {
  const [riga] = await sequelize.query<{ presaIl: Date }>(
    `UPDATE vesti_web SET presa_il = date_trunc('milliseconds', now()) WHERE ${PRESA_VALIDA} RETURNING presa_il AS "presaIl"`,
    { type: QueryTypes.SELECT, replacements: { ...presa } }
  );
  return riga ? { ...presa, presaIl: riga.presaIl } : null;
}

/** Come finisce una lettura non riuscita. */
export interface EsitoSenzaLettura {
  stato: 'da-leggere' | 'non-letta';
  tentativi: number;
  riprovaDal: Date | null;
  motivo: string | null;
}

/** Lascia il volantino senza una lettura nuova: quella che aveva resta. */
export async function lasciaPresa(presa: Presa, esito: EsitoSenzaLettura): Promise<void> {
  await sequelize.query(
    `UPDATE vesti_web SET stato = :stato, tentativi = :tentativi, riprova_dal = :riprovaDal, motivo = :motivo, presa_il = NULL WHERE ${PRESA_VALIDA}`,
    { type: QueryTypes.UPDATE, replacements: { ...presa, ...esito } }
  );
}

// ─── Scritture ──────────────────────────────────────────────────────

/** Una riga per contenuto. La data si rinnova: un'immagine che torna in uso non deve sparire con la pulizia di oggi. */
async function salvaImmagini(idGdo: string, immagini: readonly EstrattoVeste[], transaction: Transaction): Promise<void> {
  for (const { impronta, contenuto, larghezza, altezza } of immagini) {
    await sequelize.query(
      `INSERT INTO immagini_veste (id_gdo, impronta, contenuto, larghezza, altezza, creata_il)
       VALUES ($idGdo, $impronta, $contenuto, $larghezza, $altezza, now())
       ON CONFLICT (id_gdo, impronta) DO UPDATE SET creata_il = EXCLUDED.creata_il`,
      { type: QueryTypes.INSERT, bind: { idGdo, impronta, contenuto, larghezza, altezza }, transaction }
    );
  }
}

async function salvaGrafiche(idGdo: string, grafiche: readonly NuovaGrafica[], transaction: Transaction): Promise<void> {
  for (const { segni, ...grafica } of grafiche) {
    await sequelize.query(
      `INSERT INTO grafiche_web (id, id_gdo, ruolo, segni, testo, impronta_immagine, confermata_il, confermata_da)
       VALUES (:id, :idGdo, :ruolo, CAST(:segni AS jsonb), :testo, :improntaImmagine,
               CASE WHEN :confermataDa IS NULL THEN NULL ELSE now() END, :confermataDa)`,
      { type: QueryTypes.INSERT, replacements: { ...grafica, idGdo, segni: JSON.stringify(segni) }, transaction }
    );
  }
}

/** False, senza scrivere niente, se la presa non c'e' piu'. */
export const salvaLettura = (idGdo: string, presa: Presa, { lettura, copertina, nuoveImmagini, nuoveGrafiche }: LetturaDaSalvare): Promise<boolean> =>
  sequelize.transaction(async transaction => {
    const righe = await sequelize.query(
      `UPDATE vesti_web SET stato = :stato, lettura = CAST(:lettura AS jsonb), copertina = CAST(:copertina AS jsonb), immagini = CAST(:immagini AS jsonb),
              tentativi = 0, motivo = NULL, presa_il = NULL, letta_il = now()
       WHERE ${PRESA_VALIDA}
       RETURNING 1`,
      {
        type: QueryTypes.SELECT, transaction,
        replacements: {
          ...presa, stato: isCerta(lettura) ? 'certa' : 'da-confermare',
          lettura: JSON.stringify(lettura), copertina: JSON.stringify(copertina), immagini: JSON.stringify(immaginiDi(lettura)),
        },
      }
    );
    if (righe.length === 0) return false;
    await salvaImmagini(idGdo, nuoveImmagini, transaction);
    await salvaGrafiche(idGdo, nuoveGrafiche, transaction);
    return true;
  });

/** Il volantino torna da leggere; la lettura che ha resta in uso, e una in corso si butta. */
const DA_LEGGERE = `stato = 'da-leggere', tentativi = 0, presa_il = NULL, riprova_dal = NULL, motivo = NULL`;

export async function rimettiDaLeggere(idGdo: string, { idKit, improntaPdf }: VolantinoConPdf): Promise<void> {
  await sequelize.query(
    `UPDATE vesti_web SET ${DA_LEGGERE} WHERE id_gdo = :idGdo AND id_runtime_kit = :idKit AND impronta_pdf = :improntaPdf`,
    { type: QueryTypes.UPDATE, replacements: { idGdo, idKit, improntaPdf } }
  );
}

/**
 * Una grafica scelta a mano, con la sua immagine. Con un riquadro di servizio tornano da leggere i
 * volantini da confermare che ne hanno in copertina almeno una sagoma: negli altri non cambia niente.
 */
export const salvaGraficaScelta = (idGdo: string, grafica: NuovaGrafica, immagine: EstrattoVeste, oggi: string): Promise<void> =>
  sequelize.transaction(async transaction => {
    await salvaImmagini(idGdo, [immagine], transaction);
    await salvaGrafiche(idGdo, [grafica], transaction);
    if (grafica.ruolo !== 'servizio') return;
    await sequelize.query(
      `UPDATE vesti_web v SET ${DA_LEGGERE}
       FROM runtime_kit k JOIN promo p ON p.id_promo = k.id_promo
       WHERE v.id_gdo = :idGdo AND v.stato = 'da-confermare' AND k.id = v.id_runtime_kit AND ${ULTIMO_GIORNO} >= CAST(:oggi AS date)
         AND EXISTS (SELECT 1 FROM jsonb_array_elements(v.copertina -> 'elementi') e WHERE e ->> 'segno' IN (:segni))`,
      { type: QueryTypes.UPDATE, replacements: { ...SOSTITUZIONI_FISSE, idGdo, oggi, segni: grafica.segni }, transaction }
    );
  });

/** Chi e' gia' confermata tiene chi e quando; un testo nuovo sostituisce quello di prima. */
export async function segnaConfermate(
  idGdo: string, grafiche: ReadonlyArray<{ id: string; testo: string | null }>, idUtente: string, transaction: Transaction
): Promise<void> {
  for (const { id, testo } of grafiche.filter(grafica => isUuid(grafica.id))) {
    await sequelize.query(
      `UPDATE grafiche_web
       SET testo = COALESCE(:testo, testo), confermata_il = COALESCE(confermata_il, now()),
           confermata_da = CASE WHEN confermata_il IS NULL THEN CAST(:idUtente AS uuid) ELSE confermata_da END
       WHERE id = :id AND id_gdo = :idGdo`,
      { type: QueryTypes.UPDATE, replacements: { id, testo, idUtente, idGdo }, transaction }
    );
  }
}

// ─── Volantini da confermare ────────────────────────────────────────

/** Un volantino da confermare con le sole sagome della copertina: gli elementi interi pesano. */
interface DaConfermare extends VolantinoConPdf {
  segni: string[];
}

/** Quelli di promozioni non finite, o uno solo. */
export const vestiDaConfermare = (idGdo: string, oggi: string, solo?: VolantinoConPdf): Promise<DaConfermare[]> =>
  sequelize.query<DaConfermare>(
    `SELECT v.id_runtime_kit::text AS "idKit", v.impronta_pdf AS "improntaPdf",
            jsonb_path_query_array(v.copertina, '$.elementi[*].segno ? (@ != null)') AS segni
     FROM vesti_web v
     JOIN runtime_kit k ON k.id = v.id_runtime_kit
     JOIN promo p ON p.id_promo = k.id_promo
     WHERE v.id_gdo = :idGdo AND v.stato = 'da-confermare' AND ${ULTIMO_GIORNO} >= CAST(:oggi AS date)
       ${solo ? 'AND v.id_runtime_kit = :idKit AND v.impronta_pdf = :improntaPdf' : ''}
     ORDER BY v.id_runtime_kit, v.impronta_pdf`,
    { type: QueryTypes.SELECT, replacements: { ...SOSTITUZIONI_FISSE, idGdo, oggi, idKit: solo?.idKit, improntaPdf: solo?.improntaPdf } }
  );

interface VesteLetta {
  lettura: LetturaVeste;
  copertina: ElementiPagina;
  lettaIl: Date;
}

/** La lettura di un PDF, con la copertina; null se non e' della GDO o non e' ancora stato letto. */
export async function vesteLetta(idGdo: string, { idKit, improntaPdf }: VolantinoConPdf): Promise<VesteLetta | null> {
  if (!isUuid(idKit)) return null;
  const [riga] = await sequelize.query<VesteLetta>(
    `SELECT lettura, copertina, letta_il AS "lettaIl" FROM vesti_web
     WHERE id_gdo = :idGdo AND id_runtime_kit = :idKit AND impronta_pdf = :improntaPdf AND lettura IS NOT NULL AND copertina IS NOT NULL`,
    { type: QueryTypes.SELECT, replacements: { idGdo, idKit, improntaPdf } }
  );
  return riga ?? null;
}

/** Il volantino diventa certo, se la sua lettura e' ancora quella guardata. */
export async function rendiCerta({ idKit, improntaPdf }: VolantinoConPdf, lettaIl: Date, lettura: LetturaVeste): Promise<void> {
  await sequelize.query(
    `UPDATE vesti_web SET stato = 'certa', lettura = CAST(:lettura AS jsonb), immagini = CAST(:immagini AS jsonb)
     WHERE id_runtime_kit = :idKit AND impronta_pdf = :improntaPdf AND stato = 'da-confermare'
       AND date_trunc('milliseconds', letta_il) = :lettaIl`,
    {
      type: QueryTypes.UPDATE,
      replacements: { idKit, improntaPdf, lettaIl, lettura: JSON.stringify(lettura), immagini: JSON.stringify(immaginiDi(lettura)) },
    }
  );
}

// ─── Pulizia ────────────────────────────────────────────────────────

interface EsitoPulizia {
  letture: number;
  grafiche: number;
  immagini: number;
}

/**
 * Toglie le letture di promozioni finite da tempo, poi le grafiche mai confermate che nessuna lettura ne'
 * regia nomina, poi le immagini rimaste senza nessuno. Grafiche e immagini hanno almeno un giorno: non
 * si tocca cio' che qualcuno sta salvando adesso.
 */
export async function pulisciVesti(idGdo: string, oggi: string): Promise<EsitoPulizia> {
  const togli = async (sql: string): Promise<number> => (await sequelize.query(`${sql} RETURNING 1`, {
    type: QueryTypes.SELECT,
    replacements: { ...SOSTITUZIONI_FISSE, idGdo, oggi, conservazione: GIORNI_DI_CONSERVAZIONE, superate: GIORNI_LETTURE_SUPERATE },
  })).length;

  const letture = await togli(
    `DELETE FROM vesti_web v USING runtime_kit k, promo p
     WHERE v.id_gdo = :idGdo AND k.id = v.id_runtime_kit AND p.id_promo = k.id_promo
       AND (${ULTIMO_GIORNO} < CAST(:oggi AS date) - :conservazione
         OR (${ULTIMO_GIORNO} < CAST(:oggi AS date) - :superate AND EXISTS (
           SELECT 1 FROM vesti_web nuova
           WHERE nuova.id_runtime_kit = v.id_runtime_kit AND nuova.letta_il > v.letta_il)))`
  );
  const grafiche = await togli(
    `DELETE FROM grafiche_web g
     WHERE g.id_gdo = :idGdo AND g.confermata_il IS NULL AND g.creata_il < now() - INTERVAL '1 day'
       AND NOT EXISTS (
         SELECT 1 FROM vesti_web v
         WHERE v.id_gdo = g.id_gdo
           AND v.lettura @> jsonb_build_object('capitoli', jsonb_build_array(jsonb_build_object('testata', jsonb_build_object('grafica', g.id::text)))))
       AND NOT EXISTS (
         SELECT 1 FROM regie_web r
         WHERE r.id_gdo = g.id_gdo AND strpos(concat(r.bozza::text, r.pubblicata::text), g.id::text) > 0)`
  );
  const immagini = await togli(
    `DELETE FROM immagini_veste i
     WHERE i.id_gdo = :idGdo AND i.creata_il < now() - INTERVAL '1 day'
       AND NOT EXISTS (SELECT 1 FROM vesti_web v WHERE v.id_gdo = i.id_gdo AND v.immagini @> to_jsonb(i.impronta))
       AND NOT EXISTS (SELECT 1 FROM grafiche_web g WHERE g.id_gdo = i.id_gdo AND g.impronta_immagine = i.impronta)`
  );
  return { letture, grafiche, immagini };
}
