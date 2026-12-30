import { QueryTypes, type Transaction } from 'sequelize';
import { MEMBRI_MINIMI_PROXY } from '../../../../lib/areeCanali/proxy';
import { BusinessError, NotFoundError } from '../../../../lib/errors';
import { isUuid, percorsoDaNomi, percorsoIndirizzo } from '../../../../lib/sitoWeb/percorsi';
import { sequelize } from '../../db/SequelizeConnector';
import type { AssicuraIndirizzi, CambiaPercorso } from '../../interfaces/ISitoWebService';
import { IndirizzoWeb } from '../../models/indirizzi_web';

/**
 * Gli indirizzi stabili del sito delle offerte (indirizzi_web), quelli dei QR stampati: uno principale per
 * ogni insegna e area. Un percorso assegnato non passa mai a un'altra combinazione, nemmeno quando non e'
 * piu' il principale: chi inquadra un vecchio QR deve arrivare alle sue offerte.
 */

interface CombinazioneSenzaIndirizzo {
  id_canale: string;
  id_area: string;
  insegna: string;
  area: string;
}

/** Le combinazioni attive della GDO, non proxy, che non hanno ancora un indirizzo principale. */
const senzaIndirizzo = (idGdo: string, transaction?: Transaction): Promise<CombinazioneSenzaIndirizzo[]> =>
  sequelize.query<CombinazioneSenzaIndirizzo>(
    `SELECT c.id_canali AS id_canale, a.id_aree AS id_area,
            COALESCE(NULLIF(c.nome_canali, ''), c.codice_canali) AS insegna,
            COALESCE(NULLIF(a.nome_aree, ''), a.codice_aree) AS area
     FROM combinazione_canale_area cca
     JOIN canali c ON c.id_canali = cca.id_canale_combinazione_canale_area
      AND c.id_gdo_canali = :idGdo AND cardinality(c.membri_canali) < :membriProxy
     JOIN aree a ON a.id_aree = cca.id_area_combinazione_canale_area
      AND a.id_gdo_aree = :idGdo AND cardinality(a.membri_aree) < :membriProxy
     WHERE cca.id_gdo_combinazione_canale_area = :idGdo AND cca.stato_combinazione_canale_area = 'ATTIVO'
       AND NOT EXISTS (
         SELECT 1 FROM indirizzi_web i
         WHERE i.id_gdo = :idGdo AND i.id_canale = c.id_canali AND i.id_area = a.id_aree AND i.principale)
     GROUP BY c.id_canali, a.id_aree
     ORDER BY insegna, area, c.id_canali, a.id_aree`,
    { type: QueryTypes.SELECT, replacements: { idGdo, membriProxy: MEMBRI_MINIMI_PROXY }, transaction }
  );

/** Una scrittura alla volta sugli indirizzi della GDO, anche da processi diversi. */
const inEsclusiva = (idGdo: string, scrivi: (transaction: Transaction) => Promise<void>): Promise<void> =>
  sequelize.transaction(async transaction => {
    // Un'altra scrittura ferma non deve tenere fermo chi aspetta
    await sequelize.query("SET LOCAL lock_timeout = '5s'", { transaction });
    await sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:chiave))', {
      type: QueryTypes.SELECT, replacements: { chiave: `indirizzi_web:${idGdo.toLowerCase()}` }, transaction,
    });
    await scrivi(transaction);
  });

const primoLibero = (percorso: string, presi: ReadonlySet<string>): string => {
  let libero = percorso;
  for (let numero = 2; presi.has(libero); numero += 1) libero = `${percorso}-${numero}`;
  return libero;
};

export const assicuraIndirizzi: AssicuraIndirizzi = async idGdo => {
  // Quasi sempre ci sono gia' tutti: senza transazione ne' attesa
  if ((await senzaIndirizzo(idGdo)).length === 0) return;
  await inEsclusiva(idGdo, async transaction => {
    const esistenti = await IndirizzoWeb.findAll({ where: { id_gdo: idGdo }, attributes: ['percorso'], raw: true, transaction });
    const presi = new Set(esistenti.map(({ percorso }) => percorso));
    for (const { id_canale, id_area, insegna, area } of await senzaIndirizzo(idGdo, transaction)) {
      const percorso = primoLibero(percorsoDaNomi(insegna, area), presi);
      presi.add(percorso);
      await IndirizzoWeb.create({ id_gdo: idGdo, id_canale, id_area, percorso, principale: true }, { transaction });
    }
  });
};

export const cambiaPercorso: CambiaPercorso = (idGdo, idIndirizzo, percorso) =>
  inEsclusiva(idGdo, async transaction => {
    const indirizzo = isUuid(idIndirizzo) && await IndirizzoWeb.findOne({ where: { id: idIndirizzo, id_gdo: idGdo }, raw: true, transaction });
    if (!indirizzo) throw new NotFoundError({ message: 'Indirizzo non trovato.', entityType: 'indirizzo_web', entityId: idIndirizzo });

    const combinazione = { id_gdo: idGdo, id_canale: indirizzo.id_canale, id_area: indirizzo.id_area };
    const conQuelPercorso = await IndirizzoWeb.findOne({ where: { id_gdo: idGdo, percorso }, raw: true, transaction });
    if (conQuelPercorso && (conQuelPercorso.id_canale !== indirizzo.id_canale || conQuelPercorso.id_area !== indirizzo.id_area)) {
      throw new BusinessError({
        message: `L'indirizzo ${percorsoIndirizzo(percorso)} è già di un'altra insegna e area, o lo è stato: scegline un altro.`,
        rule: 'percorso-in-uso',
      });
    }
    if (conQuelPercorso?.principale) return;

    // Prima si toglie il vecchio principale: l'indice unico ne ammette uno solo per combinazione
    await IndirizzoWeb.update({ principale: false }, { where: { ...combinazione, principale: true }, transaction });
    if (conQuelPercorso) {
      await IndirizzoWeb.update({ principale: true }, { where: { id: conQuelPercorso.id }, transaction });
    } else {
      await IndirizzoWeb.create({ ...combinazione, percorso, principale: true }, { transaction });
    }
  });
