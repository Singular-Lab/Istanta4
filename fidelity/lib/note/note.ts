import { testoPiano } from '../testo/testoFormattato';
import { isGiornoIso, problemaPeriodoCalendario } from '../consultazione/calendarioPromo';

/*
 * Contratto delle note sulla linea del tempo (spec note-linea-del-tempo): note su un giorno o su una
 * promozione, scritte in Calendario promo e in Pianificazione promo, condivise dalla GDO. Il testo è
 * semplice oppure HTML con grassetto, corsivo, elenchi e collegamenti (lib/testo/testoFormattato).
 *
 * API, relative all'indirizzo delle API:
 * - GET    /note-linea-del-tempo?dal=AAAA-MM-GG&al=AAAA-MM-GG  le note sui giorni del periodo (al massimo un anno)
 * - GET    /note-linea-del-tempo?promo=<id>                    le note di una promozione
 * - POST   /note-linea-del-tempo          { giorno } oppure { idPromo }, e { testo }
 * - PATCH  /note-linea-del-tempo/:id      { testo }   solo l'autore
 * - DELETE /note-linea-del-tempo/:id                  l'autore o il Superadmin
 * Le letture rispondono con { note: NotaLineaDelTempo[] }, dalla più vecchia; scrittura e modifica con la nota.
 */

export const PERCORSO_API_NOTE = '/note-linea-del-tempo';

/** Caratteri che si leggono: la formattazione non conta. */
export const LUNGHEZZA_MASSIMA_NOTA = 2000;

/** Limite del testo salvato, formattazione compresa: basta anche a una nota lunga piena di elenchi. */
const LUNGHEZZA_MASSIMA_SALVATA = LUNGHEZZA_MASSIMA_NOTA * 10;

export interface NotaLineaDelTempo {
  id: string;
  idGdo: string;
  /** Il nome della GDO, solo per il Superadmin senza GDO nella sessione, che vede le note di tutte. */
  nomeGdo: string | null;
  /** La promozione della nota, oppure null per una nota su un giorno. */
  idPromo: string | null;
  /** Il giorno della nota (AAAA-MM-GG), oppure null per una nota su una promozione. */
  giorno: string | null;
  testo: string;
  /** Nome leggibile dell'autore. */
  autore: string;
  /** Data e ora di scrittura, ISO 8601. */
  creataIl: string;
  /** Data e ora dell'ultima modifica del testo, ISO 8601; null se non è mai stata modificata. */
  modificataIl: string | null;
  /** L'utente della sessione è l'autore e può cambiarne il testo. */
  modificabile: boolean;
  /** L'utente della sessione può eliminarla: l'autore o il Superadmin. */
  eliminabile: boolean;
}

export interface RispostaNote {
  note: NotaLineaDelTempo[];
}

/** Il corpo di POST: esattamente uno fra `giorno` e `idPromo`. */
export interface NuovaNota {
  giorno?: string;
  idPromo?: string;
  testo: string;
}

export interface ModificaNota {
  testo: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isIdNota = (valore: unknown): valore is string => typeof valore === 'string' && UUID.test(valore);

/** Il testo come viene salvato: senza spazi ai lati. */
export const testoNota = (testo: string): string => testo.trim();

/** Perché il testo di una nota non va bene, o null. */
export function problemaTestoNota(testo: unknown): string | null {
  const visibile = typeof testo === 'string' ? testoPiano(testo) : '';
  if (typeof testo !== 'string' || visibile === '') return 'Scrivi il testo della nota.';
  if (visibile.length > LUNGHEZZA_MASSIMA_NOTA) return `La nota può avere al massimo ${LUNGHEZZA_MASSIMA_NOTA} caratteri.`;
  if (testo.length > LUNGHEZZA_MASSIMA_SALVATA) return 'La nota ha troppa formattazione: semplificala.';
  return null;
}

/** Perché il corpo di una nuova nota non va bene, o null. */
export function problemaNuovaNota(corpo: unknown): string | null {
  if (!corpo || typeof corpo !== 'object') return 'Indica il giorno o la promozione della nota.';
  const { giorno, idPromo, testo } = corpo as Record<string, unknown>;
  const conGiorno = giorno !== undefined && giorno !== null && giorno !== '';
  const conPromo = idPromo !== undefined && idPromo !== null && idPromo !== '';
  if (conGiorno === conPromo) return 'Una nota va su un giorno oppure su una promozione, non su entrambi né su nessuno.';
  if (conGiorno && !isGiornoIso(giorno)) return 'Il giorno della nota non è una data valida (AAAA-MM-GG).';
  if (conPromo && !isIdNota(idPromo)) return 'La promozione della nota non è valida.';
  return problemaTestoNota(testo);
}

/** L'autore di una nota il cui utente non c'è più. */
export const AUTORE_ELIMINATO = 'Utente eliminato';

/**
 * Cosa può fare l'utente della sessione con una nota: cambiarne il testo solo l'autore (neanche il
 * Superadmin quello degli altri), eliminarla l'autore o il Superadmin. Una nota senza autore (utente
 * eliminato) la elimina solo il Superadmin.
 */
export function permessiSullaNota(
  idAutore: string | null,
  utente: { idUtente: string; superadmin: boolean },
): Pick<NotaLineaDelTempo, 'modificabile' | 'eliminabile'> {
  const autore = idAutore !== null && idAutore.toLowerCase() === utente.idUtente.toLowerCase();
  return { modificabile: autore, eliminabile: autore || utente.superadmin };
}

/** Perché i parametri della lettura delle note non vanno bene, o null: un periodo, oppure una promozione. */
export function problemaLetturaNote(parametri: { dal?: unknown; al?: unknown; promo?: unknown }): string | null {
  const { dal, al, promo } = parametri;
  if (promo !== undefined) {
    if (dal !== undefined || al !== undefined) return 'Chiedi le note di un periodo oppure di una promozione, non entrambi.';
    return isIdNota(promo) ? null : 'La promozione non è valida.';
  }
  return problemaPeriodoCalendario(dal, al);
}
