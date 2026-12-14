import { beforeEach, describe, expect, it } from 'vitest';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../../../lib/errors';
import type { AmbitoGdo } from '../../accessi/contestoAccesso';
import type { UtenteNote } from '../../interfaces/INoteLineaDelTempoService';
import type {
  INoteLineaDelTempoRepository,
  NotaDaSalvare,
  NotaSalvata,
  PromoDelleNote,
} from '../../repositories/NoteLineaDelTempoRepository';
import { MESSAGGIO_GIORNO_SENZA_GDO, NoteLineaDelTempoService } from '../NoteLineaDelTempoService';

// Spec note-linea-del-tempo: le note appartengono alla GDO; un'altra GDO non le vede (404). Il
// Superadmin senza GDO le vede tutte, con il nome della GDO, e scrive solo sulle promozioni. Il testo
// lo cambia solo l'autore; elimina l'autore o il Superadmin.

const GDO_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const GDO_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const MARIO = '11111111-1111-4111-8111-111111111111';
const LUCIA = '22222222-2222-4222-8222-222222222222';
const SUPERADMIN = '33333333-3333-4333-8333-333333333333';
const PROMO_A = 'a0000000-0000-4000-8000-00000000000a';
const PROMO_B = 'b0000000-0000-4000-8000-00000000000b';
const PROMO_ELIMINATA = 'e0000000-0000-4000-8000-00000000000e';
const ASSENTE = 'f0000000-0000-4000-8000-00000000000f';

const NOMI_GDO: Record<string, string> = { [GDO_A]: 'Conad', [GDO_B]: 'Coop' };
const NOMI_UTENTI: Record<string, string> = { [MARIO]: 'Mario Rossi', [LUCIA]: 'Lucia Bianchi', [SUPERADMIN]: 'Anna Admin' };

/** Le note e le promozioni in memoria, con le stesse regole di lettura del repository vero. */
class RepositoryInMemoria implements INoteLineaDelTempoRepository {
  note: NotaSalvata[] = [];
  promozioni = new Map<string, PromoDelleNote>([
    [PROMO_A, { id: PROMO_A, idGdo: GDO_A, eliminata: false }],
    [PROMO_B, { id: PROMO_B, idGdo: GDO_B, eliminata: false }],
    [PROMO_ELIMINATA, { id: PROMO_ELIMINATA, idGdo: GDO_A, eliminata: true }],
  ]);
  private contatore = 0;

  /** Una nota gia' salvata, con l'ora di scrittura che segue l'ordine di inserimento. */
  aggiungi(nota: Partial<NotaSalvata> & Pick<NotaSalvata, 'idGdo'>): NotaSalvata {
    this.contatore += 1;
    const idAutore = nota.idAutore === undefined ? MARIO : nota.idAutore;
    const salvata: NotaSalvata = {
      id: `00000000-0000-4000-8000-${String(this.contatore).padStart(12, '0')}`,
      nomeGdo: NOMI_GDO[nota.idGdo] ?? null,
      idPromo: null,
      giorno: '2027-03-15',
      testo: `Nota ${this.contatore}`,
      idAutore,
      nomeAutore: idAutore ? NOMI_UTENTI[idAutore] : null,
      creataIl: new Date(Date.UTC(2027, 2, 1, 9, this.contatore)),
      modificataIl: null,
      ...nota,
    };
    this.note.push(salvata);
    return salvata;
  }

  async noteDeiGiorni(periodo: { dal: string; al: string }, idGdo: string | null) {
    return this.note.filter(n => n.giorno !== null && n.giorno >= periodo.dal && n.giorno <= periodo.al && (idGdo === null || n.idGdo === idGdo));
  }

  async noteDellaPromo(idPromo: string, idGdo: string | null) {
    return this.note.filter(n => n.idPromo === idPromo && (idGdo === null || n.idGdo === idGdo));
  }

  async nota(idNota: string) {
    return this.note.find(n => n.id === idNota) ?? null;
  }

  async promo(idPromo: string) {
    return this.promozioni.get(idPromo) ?? null;
  }

  async crea(nota: NotaDaSalvare) {
    return this.aggiungi({ idGdo: nota.idGdo, idPromo: nota.idPromo, giorno: nota.giorno, testo: nota.testo, idAutore: nota.idUtente });
  }

  async aggiornaTesto(idNota: string, testo: string) {
    const nota = this.note.find(n => n.id === idNota);
    if (!nota) return null;
    nota.testo = testo;
    nota.modificataIl = new Date(Date.UTC(2027, 2, 2, 10, 0));
    return nota;
  }

  async elimina(idNota: string) {
    const prima = this.note.length;
    this.note = this.note.filter(n => n.id !== idNota);
    return this.note.length < prima;
  }
}

const utente = (idUtente: string, ambito: AmbitoGdo, superadmin = false): UtenteNote => ({ idUtente, ambito, superadmin });

const marioDiA = utente(MARIO, { idGdo: GDO_A });
const luciaDiA = utente(LUCIA, { idGdo: GDO_A });
const luciaDiB = utente(LUCIA, { idGdo: GDO_B });
const superadminSenzaGdo = utente(SUPERADMIN, 'tutte', true);
const superadminDiA = utente(SUPERADMIN, { idGdo: GDO_A }, true);
const senzaGdo = utente(LUCIA, 'nessuna');

const MARZO = { dal: '2027-03-01', al: '2027-03-31' };

let repository: RepositoryInMemoria;
let servizio: NoteLineaDelTempoService;

beforeEach(() => {
  repository = new RepositoryInMemoria();
  servizio = new NoteLineaDelTempoService(repository);
});

describe('lettura delle note', () => {
  it('per periodo: solo le note sui giorni della GDO della sessione, dalla piu\' vecchia', async () => {
    const prima = repository.aggiungi({ idGdo: GDO_A, giorno: '2027-03-01' });
    const seconda = repository.aggiungi({ idGdo: GDO_A, giorno: '2027-03-31', idAutore: LUCIA });
    repository.aggiungi({ idGdo: GDO_A, giorno: '2027-04-01' });
    repository.aggiungi({ idGdo: GDO_B, giorno: '2027-03-15' });
    repository.aggiungi({ idGdo: GDO_A, giorno: null, idPromo: PROMO_A });

    const { note } = await servizio.leggi(MARZO, marioDiA);

    expect(note.map(n => n.id)).toEqual([prima.id, seconda.id]);
    expect(note[0]).toEqual({
      id: prima.id,
      idGdo: GDO_A,
      nomeGdo: null,
      idPromo: null,
      giorno: '2027-03-01',
      testo: prima.testo,
      autore: 'Mario Rossi',
      creataIl: prima.creataIl.toISOString(),
      modificataIl: null,
      modificabile: true,
      eliminabile: true,
    });
    expect(note[1]).toMatchObject({ autore: 'Lucia Bianchi', modificabile: false, eliminabile: false });
  });

  it('per promozione: le note della promozione della propria GDO', async () => {
    const nota = repository.aggiungi({ idGdo: GDO_A, giorno: null, idPromo: PROMO_A });
    repository.aggiungi({ idGdo: GDO_A, giorno: '2027-03-15' });

    expect((await servizio.leggi({ promo: PROMO_A }, luciaDiA)).note.map(n => n.id)).toEqual([nota.id]);
  });

  it('la promozione di un\'altra GDO, eliminata o che non esiste risponde 404', async () => {
    repository.aggiungi({ idGdo: GDO_B, giorno: null, idPromo: PROMO_B });

    await expect(servizio.leggi({ promo: PROMO_B }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.leggi({ promo: PROMO_ELIMINATA }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.leggi({ promo: ASSENTE }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.leggi({ promo: PROMO_A }, senzaGdo)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('il Superadmin senza GDO vede le note di tutte le GDO, con il nome della GDO', async () => {
    repository.aggiungi({ idGdo: GDO_A, giorno: '2027-03-10' });
    repository.aggiungi({ idGdo: GDO_B, giorno: '2027-03-11', idAutore: LUCIA });
    repository.aggiungi({ idGdo: GDO_B, giorno: null, idPromo: PROMO_B, idAutore: LUCIA });

    const { note } = await servizio.leggi(MARZO, superadminSenzaGdo);
    expect(note.map(n => [n.nomeGdo, n.modificabile, n.eliminabile])).toEqual([['Conad', false, true], ['Coop', false, true]]);

    const dellaPromo = await servizio.leggi({ promo: PROMO_B }, superadminSenzaGdo);
    expect(dellaPromo.note.map(n => n.nomeGdo)).toEqual(['Coop']);
  });

  it('il Superadmin con una GDO nella sessione vede solo quella, senza il nome della GDO', async () => {
    repository.aggiungi({ idGdo: GDO_A, giorno: '2027-03-10' });
    repository.aggiungi({ idGdo: GDO_B, giorno: '2027-03-11' });

    const { note } = await servizio.leggi(MARZO, superadminDiA);
    expect(note.map(n => [n.idGdo, n.nomeGdo])).toEqual([[GDO_A, null]]);
  });

  it('un utente senza GDO non vede note sui giorni', async () => {
    repository.aggiungi({ idGdo: GDO_A, giorno: '2027-03-10' });

    expect(await servizio.leggi(MARZO, senzaGdo)).toEqual({ note: [] });
  });

  it('l\'autore eliminato si mostra come "Utente eliminato"', async () => {
    repository.aggiungi({ idGdo: GDO_A, giorno: '2027-03-10', idAutore: null });

    const [nota] = (await servizio.leggi(MARZO, marioDiA)).note;
    expect(nota).toMatchObject({ autore: 'Utente eliminato', modificabile: false, eliminabile: false });
  });

  it('parametri non validi: 400', async () => {
    await expect(servizio.leggi({ dal: '2027-01-01', al: '2028-03-01' }, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
    await expect(servizio.leggi({}, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
    await expect(servizio.leggi({ promo: 'PROMO-1' }, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
    await expect(servizio.leggi({ promo: PROMO_A, ...MARZO }, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
  });
});

describe('scrittura di una nota', () => {
  it('su un giorno: della GDO della sessione, con il testo senza spazi ai lati', async () => {
    const nota = await servizio.crea({ giorno: '2027-03-15', testo: '  Inventario  ' }, marioDiA);

    expect(nota).toMatchObject({ idGdo: GDO_A, giorno: '2027-03-15', idPromo: null, testo: 'Inventario', autore: 'Mario Rossi', nomeGdo: null, modificabile: true, eliminabile: true });
    expect(repository.note).toHaveLength(1);
  });

  it('su una promozione della propria GDO', async () => {
    const nota = await servizio.crea({ idPromo: PROMO_A, testo: 'Bozza in ritardo' }, luciaDiA);

    expect(nota).toMatchObject({ idGdo: GDO_A, idPromo: PROMO_A, giorno: null, autore: 'Lucia Bianchi' });
  });

  it('su una promozione di un\'altra GDO, eliminata o inesistente: 404, niente salvato', async () => {
    await expect(servizio.crea({ idPromo: PROMO_B, testo: 'x' }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.crea({ idPromo: PROMO_ELIMINATA, testo: 'x' }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.crea({ idPromo: ASSENTE, testo: 'x' }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.crea({ idPromo: PROMO_A, testo: 'x' }, senzaGdo)).rejects.toBeInstanceOf(NotFoundError);
    expect(repository.note).toEqual([]);
  });

  it('il Superadmin senza GDO scrive sulle promozioni: la nota prende la GDO della promozione', async () => {
    const nota = await servizio.crea({ idPromo: PROMO_B, testo: 'Controllare i prezzi' }, superadminSenzaGdo);

    expect(nota).toMatchObject({ idGdo: GDO_B, nomeGdo: 'Coop', idPromo: PROMO_B, autore: 'Anna Admin', modificabile: true, eliminabile: true });
  });

  it('il Superadmin senza GDO non scrive sui giorni: 400 con il motivo', async () => {
    await expect(servizio.crea({ giorno: '2027-03-15', testo: 'x' }, superadminSenzaGdo))
      .rejects.toMatchObject({ httpStatus: 400, message: MESSAGGIO_GIORNO_SENZA_GDO });
    await expect(servizio.crea({ giorno: '2027-03-15', testo: 'x' }, senzaGdo)).rejects.toBeInstanceOf(BadRequestError);
    expect(repository.note).toEqual([]);
  });

  it('testo o corpo non validi: 400 con il messaggio del contratto', async () => {
    await expect(servizio.crea({ giorno: '2027-03-15', testo: '   ' }, marioDiA)).rejects.toMatchObject({ httpStatus: 400, message: 'Scrivi il testo della nota.' });
    await expect(servizio.crea({ giorno: '2027-03-15', testo: 'a'.repeat(2001) }, marioDiA)).rejects.toMatchObject({ message: 'La nota può avere al massimo 2000 caratteri.' });
    await expect(servizio.crea({ giorno: '2027-03-15', idPromo: PROMO_A, testo: 'x' }, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
    await expect(servizio.crea({ giorno: '2027-02-30', testo: 'x' }, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
    expect(repository.note).toEqual([]);
  });
});

describe('modifica del testo', () => {
  it('l\'autore cambia il testo: si aggiorna la data di modifica', async () => {
    const nota = repository.aggiungi({ idGdo: GDO_A });

    const modificata = await servizio.modifica(nota.id, { testo: ' Testo nuovo ' }, marioDiA);

    expect(modificata).toMatchObject({ id: nota.id, testo: 'Testo nuovo', modificataIl: '2027-03-02T10:00:00.000Z', modificabile: true });
  });

  it('un altro utente della GDO, e anche il Superadmin, non cambiano il testo altrui: 403', async () => {
    const nota = repository.aggiungi({ idGdo: GDO_A });

    await expect(servizio.modifica(nota.id, { testo: 'x' }, luciaDiA)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(servizio.modifica(nota.id, { testo: 'x' }, superadminSenzaGdo)).rejects.toBeInstanceOf(ForbiddenError);
    await expect(servizio.modifica(nota.id, { testo: 'x' }, superadminDiA)).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.note[0].testo).toBe(nota.testo);
  });

  it('la nota di un\'altra GDO non esiste: 404', async () => {
    const nota = repository.aggiungi({ idGdo: GDO_A, idAutore: LUCIA });

    // Anche se l'autore e' lo stesso utente, la sessione e' di un'altra GDO
    await expect(servizio.modifica(nota.id, { testo: 'x' }, luciaDiB)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.modifica(ASSENTE, { testo: 'x' }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.modifica('non-un-uuid', { testo: 'x' }, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('testo non valido: 400', async () => {
    const nota = repository.aggiungi({ idGdo: GDO_A });

    await expect(servizio.modifica(nota.id, { testo: '' }, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
    await expect(servizio.modifica(nota.id, {}, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
    await expect(servizio.modifica(nota.id, { testo: 'a'.repeat(2001) }, marioDiA)).rejects.toBeInstanceOf(BadRequestError);
  });
});

describe('eliminazione', () => {
  it('l\'autore elimina la sua nota', async () => {
    const nota = repository.aggiungi({ idGdo: GDO_A });

    expect(await servizio.elimina(nota.id, marioDiA)).toMatchObject({ id: nota.id, testo: nota.testo });
    expect(repository.note).toEqual([]);
  });

  it('il Superadmin elimina la nota di un altro, con o senza GDO nella sessione', async () => {
    const primo = repository.aggiungi({ idGdo: GDO_A });
    const secondo = repository.aggiungi({ idGdo: GDO_B, idAutore: LUCIA });

    await servizio.elimina(primo.id, superadminDiA);
    await servizio.elimina(secondo.id, superadminSenzaGdo);
    expect(repository.note).toEqual([]);
  });

  it('un altro utente della GDO non la elimina: 403', async () => {
    const nota = repository.aggiungi({ idGdo: GDO_A });

    await expect(servizio.elimina(nota.id, luciaDiA)).rejects.toBeInstanceOf(ForbiddenError);
    expect(repository.note).toHaveLength(1);
  });

  it('la nota di un\'altra GDO non esiste, neanche per il Superadmin con un\'altra GDO: 404', async () => {
    const nota = repository.aggiungi({ idGdo: GDO_B, idAutore: LUCIA });

    await expect(servizio.elimina(nota.id, marioDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.elimina(nota.id, superadminDiA)).rejects.toBeInstanceOf(NotFoundError);
    await expect(servizio.elimina(nota.id, senzaGdo)).rejects.toBeInstanceOf(NotFoundError);
    expect(repository.note).toHaveLength(1);
  });
});
