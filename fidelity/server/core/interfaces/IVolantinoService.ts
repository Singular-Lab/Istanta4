import type { Request } from 'express';
import type { AmbitoGdo } from '../accessi/contestoAccesso';
import type { BoxInsight } from '../../../lib/insightVolantino/tipi';
import { FlyerInsightsDTO } from '../dto';

export interface IVolantinoService {
  /**
   * Gli insight del volantino, solo se il kit e' della GDO dell'ambito (predefinito: tutte):
   * un kit di un'altra GDO risponde 404 come un kit inesistente. La richiesta, facoltativa, serve a
   * leggere da Istanta il catalogo dei loghi delle linee del distributore.
   */
  getFlyerInsights(guidIdKitRuntime: string, ambito?: AmbitoGdo, richiesta?: Request): Promise<FlyerInsightsDTO>;
  /**
   * I box dei volantini (id dei kit) che contengono una referenza con l'EAN, per id del kit in minuscolo,
   * come li mostrano gli insight ma letti solo dalle righe di quei box: per la storia di una referenza delle
   * API per GDO. Un kit fuori dall'ambito o senza l'EAN non compare.
   */
  boxConEan(idKit: readonly string[], ean: string, ambito: AmbitoGdo): Promise<Map<string, BoxInsight[]>>;
  prendiIVolantiniCaricatiDaDB(): Promise<any>;
}
