import { BadRequestError, ForbiddenError, NotFoundError } from '../../../lib/errors';
import {
  AUTORE_ELIMINATO,
  isIdNota,
  type NotaLineaDelTempo,
  permessiSullaNota,
  PERCORSO_API_NOTE,
  problemaLetturaNote,
  problemaNuovaNota,
  problemaTestoNota,
  type RispostaNote,
  testoNota,
} from '../../../lib/note/note';
import type { AmbitoGdo } from '../accessi/contestoAccesso';
import type { INoteLineaDelTempoService, UtenteNote } from '../interfaces/INoteLineaDelTempoService';
import type { INoteLineaDelTempoRepository, NotaSalvata, PromoDelleNote } from '../repositories/NoteLineaDelTempoRepository';

/**
 * Note sulla linea del tempo (spec note-linea-del-tempo, contratto in lib/note/note.ts): note su un
 * giorno o su una promozione, condivise dalla GDO.
 *
 * - Un utente con una GDO legge e scrive solo le note della sua GDO; una nota o una promozione di
 *   un'altra GDO, o eliminata, per lui non esiste (404, non 403: non deve sapere che c'è).
 * - Chi lavora per più GDO (Superadmin, Agenzia) senza una GDO nella sessione vede le note di tutte le
 *   GDO, con il nome della GDO; scrive sulle promozioni (la nota prende la GDO della promozione) ma
 *   non sui giorni, che senza una GDO non sono di nessuno.
 * - Il testo lo cambia solo l'autore, anche per il Superadmin; elimina l'autore o il Superadmin.
 */

export const MESSAGGIO_GIORNO_SENZA_GDO =
  'Una nota su un giorno appartiene a una GDO: senza una GDO nella sessione puoi scrivere note solo sulle promozioni.';

const notaNonTrovata = (idNota: string) =>
  new NotFoundError({ message: 'Nota non trovata.', entityType: 'nota_linea_del_tempo', entityId: idNota });

const promoNonTrovata = (idPromo: string) =>
  new NotFoundError({ message: 'Promozione non trovata.', entityType: 'promo', entityId: idPromo });

/** Le GDO si confrontano senza badare alle maiuscole: promo.gdo è testo. */
const stessaGdo = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** La GDO a cui restringere le letture: null per 'tutte'. Solo per un ambito diverso da 'nessuna'. */
const gdoDelleLetture = (ambito: Exclude<AmbitoGdo, 'nessuna'>): string | null => (ambito === 'tutte' ? null : ambito.idGdo);

export class NoteLineaDelTempoService implements INoteLineaDelTempoService {
  constructor(private readonly repository: INoteLineaDelTempoRepository) {}

  async leggi(parametri: { dal?: unknown; al?: unknown; promo?: unknown }, utente: UtenteNote): Promise<RispostaNote> {
    const problema = problemaLetturaNote(parametri);
    if (problema) throw new BadRequestError({ message: problema });

    const { ambito } = utente;
    if (parametri.promo !== undefined) {
      const idPromo = parametri.promo as string;
      if (ambito === 'nessuna') throw promoNonTrovata(idPromo);
      const promo = await this.promoVisibile(idPromo, ambito);
      const note = await this.repository.noteDellaPromo(promo.id, gdoDelleLetture(ambito));
      return { note: note.map(nota => this.comeNota(nota, utente)) };
    }

    // Un utente senza GDO non ha note sui giorni
    if (ambito === 'nessuna') return { note: [] };
    const periodo = { dal: parametri.dal as string, al: parametri.al as string };
    const note = await this.repository.noteDeiGiorni(periodo, gdoDelleLetture(ambito));
    return { note: note.map(nota => this.comeNota(nota, utente)) };
  }

  async crea(corpo: unknown, utente: UtenteNote): Promise<NotaLineaDelTempo> {
    const problema = problemaNuovaNota(corpo);
    if (problema) throw new BadRequestError({ message: problema });
    const { giorno, idPromo, testo } = corpo as Record<string, unknown>;

    // problemaNuovaNota ha gia' verificato che ci sia esattamente uno dei due, valido
    const conPromo = typeof idPromo === 'string' && idPromo !== '';
    let idGdo: string;
    if (conPromo) {
      idGdo = (await this.promoVisibile(idPromo, utente.ambito)).idGdo;
    } else {
      if (typeof utente.ambito !== 'object') throw new BadRequestError({ message: MESSAGGIO_GIORNO_SENZA_GDO });
      idGdo = utente.ambito.idGdo;
    }

    const salvata = await this.repository.crea({
      idGdo,
      idPromo: conPromo ? idPromo : null,
      giorno: conPromo ? null : giorno as string,
      testo: testoNota(testo as string),
      idUtente: utente.idUtente,
    });
    return this.comeNota(salvata, utente);
  }

  async modifica(idNota: string, corpo: unknown, utente: UtenteNote): Promise<NotaLineaDelTempo> {
    const nota = await this.notaVisibile(idNota, utente.ambito);
    if (!permessiSullaNota(nota.idAutore, utente).modificabile) {
      throw new ForbiddenError({
        message: 'Solo chi ha scritto la nota può cambiarne il testo.',
        resource: PERCORSO_API_NOTE,
        action: 'modifica',
      });
    }
    const testo = corpo && typeof corpo === 'object' ? (corpo as Record<string, unknown>).testo : undefined;
    const problema = problemaTestoNota(testo);
    if (problema) throw new BadRequestError({ message: problema });

    const aggiornata = await this.repository.aggiornaTesto(nota.id, testoNota(testo as string));
    if (!aggiornata) throw notaNonTrovata(idNota);
    return this.comeNota(aggiornata, utente);
  }

  async elimina(idNota: string, utente: UtenteNote): Promise<NotaLineaDelTempo> {
    const nota = await this.notaVisibile(idNota, utente.ambito);
    if (!permessiSullaNota(nota.idAutore, utente).eliminabile) {
      throw new ForbiddenError({
        message: 'Solo chi ha scritto la nota o il Superadmin può eliminarla.',
        resource: PERCORSO_API_NOTE,
        action: 'elimina',
      });
    }
    if (!(await this.repository.elimina(nota.id))) throw notaNonTrovata(idNota);
    return this.comeNota(nota, utente);
  }

  /** La promozione, se l'utente la vede: della sua GDO (o di qualunque, per 'tutte') e non eliminata. */
  private async promoVisibile(idPromo: string, ambito: AmbitoGdo): Promise<PromoDelleNote & { idGdo: string }> {
    if (ambito === 'nessuna') throw promoNonTrovata(idPromo);
    const promo = await this.repository.promo(idPromo);
    if (!promo || promo.eliminata || promo.idGdo === null) throw promoNonTrovata(idPromo);
    if (ambito !== 'tutte' && !stessaGdo(promo.idGdo, ambito.idGdo)) throw promoNonTrovata(idPromo);
    return { ...promo, idGdo: promo.idGdo };
  }

  /** La nota, se l'utente la vede: della sua GDO, o di qualunque per 'tutte'. */
  private async notaVisibile(idNota: string, ambito: AmbitoGdo): Promise<NotaSalvata> {
    if (!isIdNota(idNota) || ambito === 'nessuna') throw notaNonTrovata(idNota);
    const nota = await this.repository.nota(idNota);
    if (!nota) throw notaNonTrovata(idNota);
    if (ambito !== 'tutte' && !stessaGdo(nota.idGdo, ambito.idGdo)) throw notaNonTrovata(idNota);
    return nota;
  }

  private comeNota(nota: NotaSalvata, utente: UtenteNote): NotaLineaDelTempo {
    return {
      id: nota.id,
      idGdo: nota.idGdo,
      // Il nome della GDO solo per chi vede le note di tutte le GDO
      nomeGdo: utente.ambito === 'tutte' ? nota.nomeGdo ?? nota.idGdo : null,
      idPromo: nota.idPromo,
      giorno: nota.giorno,
      testo: nota.testo,
      autore: nota.nomeAutore ?? AUTORE_ELIMINATO,
      creataIl: nota.creataIl.toISOString(),
      modificataIl: nota.modificataIl ? nota.modificataIl.toISOString() : null,
      ...permessiSullaNota(nota.idAutore, utente),
    };
  }
}
