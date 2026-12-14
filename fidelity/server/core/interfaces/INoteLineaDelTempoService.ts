import type { NotaLineaDelTempo, RispostaNote } from '../../../lib/note/note';
import type { AmbitoGdo } from '../accessi/contestoAccesso';

/** Chi legge o scrive le note: l'utente della sessione e le GDO di cui vede le note. */
export interface UtenteNote {
  idUtente: string;
  superadmin: boolean;
  /**
   * La GDO della sessione; 'tutte' per chi lavora per più GDO (Superadmin, Agenzia) senza una GDO
   * nella sessione, 'nessuna' per un utente senza GDO.
   */
  ambito: AmbitoGdo;
}

/**
 * Note sulla linea del tempo (spec note-linea-del-tempo, contratto in lib/note/note.ts). Una nota o
 * una promozione di un'altra GDO non esiste per l'utente (NotFoundError); i corpi e i parametri non
 * validi sono BadRequestError, le azioni non permesse sulla nota ForbiddenError.
 */
export interface INoteLineaDelTempoService {
  /** `{ dal, al }`: le note sui giorni del periodo; `{ promo }`: le note della promozione. Dalla più vecchia. */
  leggi(parametri: { dal?: unknown; al?: unknown; promo?: unknown }, utente: UtenteNote): Promise<RispostaNote>;
  /** `{ giorno }` oppure `{ idPromo }`, e `{ testo }`: la nota scritta. */
  crea(corpo: unknown, utente: UtenteNote): Promise<NotaLineaDelTempo>;
  /** `{ testo }`, solo l'autore: la nota modificata. */
  modifica(idNota: string, corpo: unknown, utente: UtenteNote): Promise<NotaLineaDelTempo>;
  /** L'autore o il Superadmin: la nota com'era prima di eliminarla. */
  elimina(idNota: string, utente: UtenteNote): Promise<NotaLineaDelTempo>;
}
