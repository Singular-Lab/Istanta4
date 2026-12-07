import type { RispostaRicercaVeloce } from '../../../lib/ricercaVeloce';
import type { AmbitoGdo, ContestoAccesso } from '../accessi/contestoAccesso';

/** Chi cerca: il contesto d'accesso (permessi delle pagine) e la GDO di cui legge i dati. */
export interface RichiedenteRicercaVeloce {
  /** Null senza sessione: nessun dato. */
  contesto: ContestoAccesso | null;
  /** 'tutte' per chi opera per piu' GDO senza indicarne una, 'nessuna' per un utente senza GDO. */
  ambito: AmbitoGdo;
}

/**
 * Ricerca veloce della barra in alto (GET /api/ricerca-veloce): promozioni, kit in lavorazione,
 * ordini di stampa, volantini pubblicati e punti vendita della GDO, ciascun gruppo solo se l'utente
 * puo' aprire la pagina dei suoi risultati. Nessuna cache: ogni chiamata legge i dati correnti.
 */
export interface IRicercaVeloceService {
  /** `testo` come arriva nella richiesta: sotto i 2 caratteri gruppi vuoti senza leggere il database. */
  cerca(testo: unknown, richiedente: RichiedenteRicercaVeloce): Promise<RispostaRicercaVeloce>;
}
