import { QueryTypes } from 'sequelize';
import type { AnagraficaAreeCanali, CombinazioneAnagrafica, VoceAnagraficaDTO } from '../../../lib/areeCanali/anagrafica';
import { NESSUN_PROXY, type ProxyNoti } from '../../../lib/areeCanali/proxy';
import type { AmbitoGdo } from '../accessi/contestoAccesso';
import { sequelize } from '../db';

/**
 * Accesso ai dati per canali e aree proxy (lib/areeCanali/proxy.ts) e per la pagina Aree e canali.
 * TASK-2a519749: la divisione dei design proxy in pezzi non c'e' piu'; i kit maschera stanno in
 * services/kitMaschera.ts.
 * Le tabelle sono piccole (decine di righe per GDO): si leggono direttamente, sempre aggiornate,
 * invece delle viste materializzate.
 */

/** Tutti i canali e le aree proxy, con i loro membri. */
export async function caricaProxy(): Promise<ProxyNoti> {
  const [canali, aree] = await Promise.all([
    sequelize.query<{ id: string; membri: string[] }>(
      'SELECT id_canali AS id, membri_canali::text[] AS membri FROM canali WHERE cardinality(membri_canali) >= 2',
      { type: QueryTypes.SELECT }
    ),
    sequelize.query<{ id: string; membri: string[] }>(
      'SELECT id_aree AS id, membri_aree::text[] AS membri FROM aree WHERE cardinality(membri_aree) >= 2',
      { type: QueryTypes.SELECT }
    ),
  ]);
  if (canali.length === 0 && aree.length === 0) return NESSUN_PROXY;
  return {
    canali: new Map(canali.map(c => [c.id, c.membri])),
    aree: new Map(aree.map(a => [a.id, a.membri])),
  };
}

/** La combinazione usa un canale o un'area proxy? */
export async function combinazioneConProxy(idCombinazione: string | null | undefined): Promise<boolean> {
  if (!idCombinazione) return false;
  const righe = await sequelize.query(
    `SELECT 1
       FROM combinazione_canale_area cca
       LEFT JOIN canali c ON c.id_canali = cca.id_canale_combinazione_canale_area
       LEFT JOIN aree a ON a.id_aree = cca.id_area_combinazione_canale_area
      WHERE cca.id_combinazione_canale_area = :id
        AND (cardinality(c.membri_canali) >= 2 OR cardinality(a.membri_aree) >= 2)`,
    { replacements: { id: idCombinazione }, type: QueryTypes.SELECT }
  );
  return righe.length > 0;
}

// I membri escono come text[]: il driver li legge sempre come elenco di stringhe
const filtroGdo = (ambito: AmbitoGdo, colonna: string) =>
  ambito === 'tutte' ? 'TRUE' : ambito === 'nessuna' ? 'FALSE' : `${colonna} = :idGdo`;

/**
 * Aree, canali e combinazioni della GDO, per la pagina Aree e canali e per chi ne usa i dati
 * (regole del menabò, filtri dello Storico volantini). `'tutte'` per chi opera su piu' GDO senza
 * averne scelta una.
 */
export async function anagraficaAreeCanali(ambito: AmbitoGdo): Promise<AnagraficaAreeCanali> {
  const replacements = typeof ambito === 'object' ? { idGdo: ambito.idGdo } : {};
  const [aree, canali, combinazioni] = await Promise.all([
    sequelize.query<VoceAnagraficaDTO>(
      `SELECT id_aree AS id, codice_aree AS codice, nome_aree AS nome, id_gdo_aree AS id_gdo, membri_aree::text[] AS membri,
              createdat, updatedat
         FROM aree WHERE ${filtroGdo(ambito, 'id_gdo_aree')}
        ORDER BY nome_aree, codice_aree`,
      { replacements, type: QueryTypes.SELECT }
    ),
    sequelize.query<VoceAnagraficaDTO>(
      `SELECT id_canali AS id, codice_canali AS codice, nome_canali AS nome, id_gdo_canali AS id_gdo, membri_canali::text[] AS membri,
              createdat, updatedat
         FROM canali WHERE ${filtroGdo(ambito, 'id_gdo_canali')}
        ORDER BY nome_canali, codice_canali`,
      { replacements, type: QueryTypes.SELECT }
    ),
    sequelize.query<CombinazioneAnagrafica>(
      `SELECT cca.id_combinazione_canale_area AS id,
              cca.id_gdo_combinazione_canale_area AS id_gdo,
              cca.id_canale_combinazione_canale_area AS id_canale,
              cca.id_area_combinazione_canale_area AS id_area,
              cca.stato_combinazione_canale_area AS stato,
              c.codice_canali AS canale_codice, c.nome_canali AS canale_nome,
              a.codice_aree AS area_codice, a.nome_aree AS area_nome,
              concat(c.codice_canali, '_', a.codice_aree) AS sigla,
              (cardinality(c.membri_canali) >= 2 OR cardinality(a.membri_aree) >= 2) IS TRUE AS proxy,
              cca.createdat, cca.updatedat
         FROM combinazione_canale_area cca
         LEFT JOIN canali c ON c.id_canali = cca.id_canale_combinazione_canale_area
         LEFT JOIN aree a ON a.id_aree = cca.id_area_combinazione_canale_area
        WHERE ${filtroGdo(ambito, 'cca.id_gdo_combinazione_canale_area')}
        ORDER BY c.nome_canali, a.nome_aree`,
      { replacements, type: QueryTypes.SELECT }
    ),
  ]);
  return { aree, canali, combinazioni };
}
