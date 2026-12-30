import { QueryTypes } from 'sequelize';
import { MEMBRI_MINIMI_PROXY } from '../../../lib/areeCanali/proxy';
import { sequelize } from '../db/SequelizeConnector';
import type { NegoziDelSito, NegozioDelSito } from '../interfaces/IRegiaService';
import { presenzeVolantiniSql, rettificheVolantiniSql } from '../utils/metadatiPuntoVendita';

/**
 * I punti vendita sul sito delle offerte. Insegna e area sono quelle di adesso, dalla loro combinazione, e non
 * stanno nell'indirizzo del negozio: se cambiano, il suo QR resta valido. L'anagrafica non ha uno stato: un
 * punto vendita c'e' finche' non lo si elimina.
 */

export const negoziDelSito: NegoziDelSito = (idGdo, dove) =>
  sequelize.query<NegozioDelSito>(
    `SELECT pv.id_puntivendita::text AS id, btrim(pv.nome_puntivendita) AS nome,
            concat_ws(', ', NULLIF(btrim(pv.indirizzo_puntivendita), ''), NULLIF(btrim(pv.citta_puntivendita), '')) AS indirizzo,
            c.id_canali::text AS "idCanale", a.id_aree::text AS "idArea",
            COALESCE(NULLIF(c.nome_canali, ''), c.codice_canali) AS insegna,
            COALESCE(NULLIF(a.nome_aree, ''), a.codice_aree) AS area
     FROM punti_vendita pv
     JOIN combinazione_canale_area cca ON cca.id_combinazione_canale_area = pv.id_combinazione_canale_area_puntivendita
     JOIN canali c ON c.id_canali = cca.id_canale_combinazione_canale_area
      AND c.id_gdo_canali = :idGdo AND cardinality(c.membri_canali) < :membriProxy
     JOIN aree a ON a.id_aree = cca.id_area_combinazione_canale_area
      AND a.id_gdo_aree = :idGdo AND cardinality(a.membri_aree) < :membriProxy
     JOIN indirizzi_web i ON i.id_gdo = :idGdo AND i.id_canale = c.id_canali AND i.id_area = a.id_aree AND i.principale
     WHERE pv.id_gdo_puntivendita = :idGdo
       ${dove === undefined ? '' : 'cifre' in dove ? 'AND left(pv.id_puntivendita::text, 8) = :cifre' : 'AND c.id_canali = :idCanale AND a.id_aree = :idArea'}
     ORDER BY lower(btrim(pv.citta_puntivendita)), lower(btrim(pv.nome_puntivendita)), pv.id_puntivendita`,
    { type: QueryTypes.SELECT, replacements: { idGdo, membriProxy: MEMBRI_MINIMI_PROXY, ...dove } }
  );

/**
 * Il volantino vale in quel punto vendita: c'e' nel suo elenco, o il volantino non ne ha uno. Un elenco di sole
 * righe non ancora abbinate non dice niente. Le rettifiche del Superadmin vincono sull'elenco stampato, come
 * nella storia del punto vendita (RIGHE_PRESENZA).
 */
export async function negozioNelVolantino(idPuntoVendita: string, idKit: string): Promise<boolean> {
  const [riga] = await sequelize.query<{ presente: boolean }>(
    `SELECT NOT (${rettificheVolantiniSql('pv.meta_puntivendita')} ? :idKit) AND (
              ${presenzeVolantiniSql('pv.meta_puntivendita')} ? :idKit
              OR EXISTS (SELECT 1 FROM punti_vendita_volantino r WHERE r.id_kit_runtime = :idKit AND r.id_punto_vendita = pv.id_puntivendita)
              OR NOT EXISTS (SELECT 1 FROM punti_vendita_volantino r WHERE r.id_kit_runtime = :idKit AND r.id_punto_vendita IS NOT NULL)
            ) AS presente
     FROM punti_vendita pv WHERE pv.id_puntivendita = :idPuntoVendita`,
    { type: QueryTypes.SELECT, replacements: { idPuntoVendita, idKit: idKit.toLowerCase() } }
  );
  return riga?.presente ?? true;
}
