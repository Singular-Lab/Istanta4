import { QueryTypes } from 'sequelize';
import { MEMBRI_MINIMI_PROXY } from '../../../lib/areeCanali/proxy';
import { STATO_LAVORAZIONE_KIT_RUNTIME, STATO_PROMO } from '../../../lib/enums';
import type { Ritocco } from '../../../lib/sitoWeb/tipi';
import { sequelize } from '../db/SequelizeConnector';
import type { VolantinoLetto } from '../interfaces/IEdizioneWebService';
import type { CandidatoVolantino } from '../interfaces/ISitoWebService';
import type { VesteDelKit } from '../interfaces/IVesteService';
import { EdizioneWeb } from '../models/edizioni_web';
import { RitoccoWeb } from '../models/ritocchi_web';
import { memoriaDiLetture } from '../utils/memoriaDiLetture';
import { FUSO_WEBPLIANT } from '../utils/visibilitaWebpliant';
import { vestiDeiKit } from './VesteWebRepository';

/**
 * Le letture del sito pubblico delle offerte. Tutto cio' che puo' cambiare (scelta dei volantini, ritiri,
 * date, ritocchi, indirizzi) si legge a ogni pagina con poche query leggere, e per le immagini una volta al
 * secondo (sitoPubblico/index.ts). Il contenuto di un'edizione non cambia piu' dopo la creazione, e la veste
 * letta dal PDF solo con la sua riga: restano nella memoria del processo e non si rileggono.
 */

export interface IndirizzoDelSito {
  id: string;
  idCanale: string;
  idArea: string;
  insegna: string;
  area: string;
  /** Il percorso principale, anche quando si e' cercato con uno vecchio. */
  percorso: string;
}

type CercaIndirizzo = { percorso: string } | { id: string } | { idCanale: string; idArea: string };

/** Gli indirizzi principali della GDO, o quello cercato: un percorso vecchio trova il principale della sua combinazione. */
async function leggiIndirizzi(idGdo: string, cerca?: CercaIndirizzo): Promise<IndirizzoDelSito[]> {
  const condizioni = cerca === undefined ? 'cercato.principale'
    : 'percorso' in cerca ? 'cercato.percorso = :percorso'
      : 'id' in cerca ? 'cercato.id = :id'
        : 'cercato.principale AND cercato.id_canale = :idCanale AND cercato.id_area = :idArea';
  return sequelize.query<IndirizzoDelSito>(
    `SELECT i.id::text AS id, i.id_canale::text AS "idCanale", i.id_area::text AS "idArea", i.percorso,
            COALESCE(NULLIF(c.nome_canali, ''), c.codice_canali) AS insegna,
            COALESCE(NULLIF(a.nome_aree, ''), a.codice_aree) AS area
     FROM indirizzi_web cercato
     JOIN indirizzi_web i ON i.id_gdo = cercato.id_gdo AND i.id_canale = cercato.id_canale AND i.id_area = cercato.id_area AND i.principale
     JOIN canali c ON c.id_canali = i.id_canale
     JOIN aree a ON a.id_aree = i.id_area
     WHERE cercato.id_gdo = :idGdo AND ${condizioni}
     ORDER BY insegna, area, i.percorso`,
    { type: QueryTypes.SELECT, replacements: { idGdo, ...cerca } }
  );
}

export const indirizziDelSito = (idGdo: string): Promise<IndirizzoDelSito[]> => leggiIndirizzi(idGdo);

export const trovaIndirizzo = async (idGdo: string, cerca: CercaIndirizzo): Promise<IndirizzoDelSito | null> =>
  (await leggiIndirizzi(idGdo, cerca))[0] ?? null;

/** Un volantino che il sito puo' mostrare, senza il suo contenuto. */
export interface VolantinoDelSito extends Omit<CandidatoVolantino, 'offerte'> {
  idCanale: string;
  idArea: string;
  /** Con il canale e il formato, la regia del volantino. */
  idPromo: string;
  idFormato: string;
  /** L'ultima edizione del kit. */
  idEdizione: string;
  nomeSito: string | null;
  /** Cambia con ogni scrittura sulle letture del suo PDF; null se non ce ne sono. */
  versioneVeste: string | null;
}

/**
 * I volantini con un'edizione, non ritirati, di un kit ammesso (pubblicato, attivo, di una promozione non
 * eliminata ne' finita, non proxy) della GDO: anche quelli che si vedranno piu' avanti, le date lo dicono.
 * L'export del PDF non si guarda: durante una riesportazione manca, ma l'edizione ha il suo. La versione della
 * veste e' l'ultima transazione che ha scritto ogni sua riga (xmin): la lettura, che pesa, si riprende solo allora.
 */
export const volantiniDelSito = (
  idGdo: string,
  oggi: string,
  dove: { idCanale: string; idArea: string } | { idKit: string } | Record<string, never> = {}
): Promise<VolantinoDelSito[]> =>
  sequelize.query<VolantinoDelSito>(
    `SELECT k.id::text AS "idKit", k.id_canale::text AS "idCanale", k.id_area::text AS "idArea",
            k.id_promo AS "idPromo", k.id_formato::text AS "idFormato", e.id::text AS "idEdizione",
            to_char(p.validita_dal AT TIME ZONE :fuso, 'YYYY-MM-DD') AS dal,
            to_char(p.validita_al AT TIME ZONE :fuso, 'YYYY-MM-DD') AS al,
            to_char((p.validita_dal AT TIME ZONE :fuso)::date - COALESCE(p.offset_visibilita, 0), 'YYYY-MM-DD') AS "visibileDal",
            v.nome_sito AS "nomeSito", COALESCE(v.in_evidenza, FALSE) AS "inEvidenza",
            (SELECT string_agg(w.impronta_pdf || ':' || w.xmin::text, ',' ORDER BY w.impronta_pdf)
             FROM vesti_web w WHERE w.id_runtime_kit = k.id) AS "versioneVeste"
     FROM runtime_kit k
     JOIN promo p ON p.id_promo = k.id_promo AND p.stato::text <> :eliminata
     JOIN canali c ON c.id_canali = k.id_canale AND c.id_gdo_canali = :idGdo AND cardinality(c.membri_canali) < :membriProxy
     JOIN aree a ON a.id_aree = k.id_area AND a.id_gdo_aree = :idGdo AND cardinality(a.membri_aree) < :membriProxy
     JOIN LATERAL (
       SELECT w.id FROM edizioni_web w WHERE w.id_runtime_kit = k.id ORDER BY w.versione DESC LIMIT 1
     ) e ON TRUE
     LEFT JOIN volantini_web v ON v.id_runtime_kit = k.id
     WHERE k.stato_lavorazione::text = :pubblicato AND k.stato::text = 'ATTIVO' AND v.ritirato_il IS NULL
       AND (p.validita_al AT TIME ZONE :fuso)::date >= CAST(:oggi AS date)
       ${'idKit' in dove ? 'AND k.id = :idKit' : 'idCanale' in dove ? 'AND k.id_canale = :idCanale AND k.id_area = :idArea' : ''}
     ORDER BY p.validita_dal, k.id`,
    {
      type: QueryTypes.SELECT,
      replacements: {
        idGdo, oggi, ...dove, fuso: FUSO_WEBPLIANT, membriProxy: MEMBRI_MINIMI_PROXY,
        eliminata: STATO_PROMO.ELIMINATA, pubblicato: STATO_LAVORAZIONE_KIT_RUNTIME.PUBBLICATO,
      },
    }
  );

/**
 * L'insegna e l'area hanno avuto un volantino sul sito, anche ritirato o finito; con `cifreKit`, quel
 * volantino. Resta vero anche dopo l'eliminazione del kit.
 */
export const haAvutoEdizioni = async (idGdo: string, idCanale: string, idArea: string, cifreKit?: string): Promise<boolean> => {
  const righe = await sequelize.query(
    `SELECT 1 FROM edizioni_web
     WHERE id_gdo = :idGdo AND id_canale = :idCanale AND id_area = :idArea
       ${cifreKit === undefined ? '' : 'AND left(id_runtime_kit::text, 8) = :cifreKit'}
     LIMIT 1`,
    { type: QueryTypes.SELECT, replacements: { idGdo, idCanale, idArea, cifreKit } }
  );
  return righe.length > 0;
};

/** I ritocchi di piu' volantini, per id del kit; un kit senza ritocchi non compare. */
export const ritocchiDeiVolantini = async (idKit: readonly string[]): Promise<Map<string, Ritocco[]>> => {
  const perKit = new Map<string, Ritocco[]>();
  if (idKit.length === 0) return perKit;
  const righe = await RitoccoWeb.findAll({
    where: { id_runtime_kit: [...idKit] }, order: ['id_runtime_kit', 'chiave_prodotto', 'tipo'], raw: true,
  });
  for (const { id_runtime_kit, chiave_prodotto: chiave, tipo, valore } of righe) {
    perKit.set(id_runtime_kit, [...(perKit.get(id_runtime_kit) ?? []), { chiave, tipo, valore }]);
  }
  return perKit;
};

/** Piu' dei volantini online insieme: in tutto poche decine di MB. */
const VOLANTINI_IN_MEMORIA = 60;
const edizioni = memoriaDiLetture<VolantinoLetto>(VOLANTINI_IN_MEMORIA);
const vesti = memoriaDiLetture<VesteLetta | null>(VOLANTINI_IN_MEMORIA);

/** Il contenuto di un'edizione. */
export const contenutoEdizione = (idEdizione: string): Promise<VolantinoLetto> =>
  edizioni(idEdizione, async () => {
    const { id_runtime_kit: idKit, contenuto, privato } = await EdizioneWeb.findByPk(idEdizione, {
      attributes: ['id_runtime_kit', 'contenuto', 'privato'], raw: true, rejectOnEmpty: true,
    });
    return { idKit, contenuto, privato };
  });

/** Quello che serve al sito di una lettura del PDF: gli elementi della copertina, che pesano, no. */
export type VesteLetta = Pick<NonNullable<VesteDelKit['letta']>, 'certa' | 'lettura'>;

/** La lettura del PDF da usare per un volantino, null se non ce n'e' una. Senza `versione` si rilegge ogni volta. */
export async function vesteDelVolantino(idKit: string, improntaPdf: string, versione?: string | null): Promise<VesteLetta | null> {
  if (versione === null) return null;
  const leggi = async (): Promise<VesteLetta | null> => {
    const letta = (await vestiDeiKit([{ idKit, improntaPdf }])).get(idKit)?.letta;
    return letta ? { certa: letta.certa, lettura: letta.lettura } : null;
  };
  return versione === undefined ? leggi() : vesti(`${idKit} ${improntaPdf} ${versione}`, leggi);
}
