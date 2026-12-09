import { validate as uuidValido } from 'uuid';
import { NotFoundError } from '../../../lib/errors';
import { Area } from '../models/aree';
import { Canale } from '../models/canali';

/*
 * Spec referenze-webpliant, "Referenze pubbliche per area e canale": l'area e il canale indicati da
 * una richiesta di referenze di un workspace WebPliant devono essere della GDO del workspace
 * (workspace.id_gdo). Altrimenti per quel workspace non esistono: 404, e nessuna referenza. Senza
 * area, nell'editor, i kit si cercano solo fra le aree della GDO del workspace.
 */

const nonTrovata = (entityType: 'Area' | 'Canale', id: string) => new NotFoundError({
  message: entityType === 'Area' ? 'Area non trovata' : 'Canale non trovato',
  entityType,
  entityId: id,
});

/** Lancia NotFoundError se l'area o il canale indicati non sono della GDO del workspace. */
export async function verificaAreaCanaleDelWorkspace(idGdo: string, idArea?: string, idCanale?: string): Promise<void> {
  const gdoValida = typeof idGdo === 'string' && uuidValido(idGdo);
  if (idArea) {
    const area = gdoValida && uuidValido(idArea)
      ? await Area.findOne({ where: { id_aree: idArea, id_gdo_aree: idGdo }, attributes: ['id_aree'], raw: true })
      : null;
    if (!area) throw nonTrovata('Area', idArea);
  }
  if (idCanale) {
    const canale = gdoValida && uuidValido(idCanale)
      ? await Canale.findOne({ where: { id_canali: idCanale, id_gdo_canali: idGdo }, attributes: ['id_canali'], raw: true })
      : null;
    if (!canale) throw nonTrovata('Canale', idCanale);
  }
}

/** Le aree della GDO del workspace: senza un'area indicata i kit si cercano solo fra queste. */
export async function areeDellaGdo(idGdo: string): Promise<string[]> {
  if (typeof idGdo !== 'string' || !uuidValido(idGdo)) return [];
  const aree = await Area.findAll({ where: { id_gdo_aree: idGdo }, attributes: ['id_aree'], raw: true });
  return aree.map((area) => area.id_aree);
}
