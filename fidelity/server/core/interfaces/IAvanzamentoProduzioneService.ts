import type { Request } from 'express';
import type { PeriodoCalendario } from '../../../lib/consultazione/calendarioPromo';
import type { PianificazionePromo } from '../../../lib/pianificazione/pianificazione';
import type { AvanzamentoProduzione } from '../../../lib/produzione/avanzamento';

/**
 * Pagina Avanzamento produzione (contratto in lib/produzione/avanzamento.ts). La richiesta serve
 * solo per chiedere a Istanta i kit non ancora avviati delle promo.
 */
export interface IAvanzamentoProduzioneService {
  /** Promo in corso della GDO indicata (tutte con null), con i loro kit volantino e POP. */
  getAvanzamento(idGdo: string | null, req: Request): Promise<AvanzamentoProduzione>;
  /** Promo non eliminate del periodo con fasi e kit, della GDO indicata (tutte con null); 400 per un periodo non valido. */
  getPianificazione(periodo: Partial<PeriodoCalendario>, idGdo: string | null, req: Request): Promise<PianificazionePromo>;
}
