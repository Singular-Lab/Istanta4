import { describe, expect, it } from 'vitest';
import {
  AUTORE_ELIMINATO,
  isIdNota,
  LUNGHEZZA_MASSIMA_NOTA,
  permessiSullaNota,
  problemaLetturaNote,
  problemaNuovaNota,
  problemaTestoNota,
  testoNota,
} from '../note';

// Spec note-linea-del-tempo: note su un giorno o su una promozione, con un testo da 1 a 2000
// caratteri; si leggono per periodo (al massimo un anno) oppure per promozione.

const ID = '7f4c2b1e-1d2a-4c3b-9e8f-0a1b2c3d4e5f';
const AUTORE = '11111111-1111-4111-8111-111111111111';
const ALTRO = '22222222-2222-4222-8222-222222222222';

describe('testo della nota', () => {
  it('rifiuta un testo vuoto, di soli spazi o che non e\' testo', () => {
    expect(problemaTestoNota('')).toBe('Scrivi il testo della nota.');
    expect(problemaTestoNota('   \n\t ')).toBe('Scrivi il testo della nota.');
    expect(problemaTestoNota(undefined)).toBe('Scrivi il testo della nota.');
    expect(problemaTestoNota(42)).toBe('Scrivi il testo della nota.');
  });

  it('accetta fino a 2000 caratteri, senza contare gli spazi ai lati', () => {
    expect(LUNGHEZZA_MASSIMA_NOTA).toBe(2000);
    expect(problemaTestoNota('a'.repeat(2000))).toBeNull();
    expect(problemaTestoNota(`  ${'a'.repeat(2000)}  `)).toBeNull();
    expect(problemaTestoNota('a'.repeat(2001))).toBe('La nota può avere al massimo 2000 caratteri.');
  });

  it('la formattazione non conta fra i 2000 caratteri, ma una nota senza testo resta vuota', () => {
    expect(problemaTestoNota(`<p><strong>${'a'.repeat(2000)}</strong></p>`)).toBeNull();
    expect(problemaTestoNota(`<p><strong>${'a'.repeat(2001)}</strong></p>`)).toBe('La nota può avere al massimo 2000 caratteri.');
    expect(problemaTestoNota('<p><br></p>')).toBe('Scrivi il testo della nota.');
  });

  it('rifiuta una formattazione sproporzionata', () => {
    expect(problemaTestoNota(`<p>${'<strong></strong>'.repeat(2000)}a</p>`)).toBe('La nota ha troppa formattazione: semplificala.');
  });

  it('il testo si salva senza spazi ai lati', () => {
    expect(testoNota('  Consegna anticipata al 12  ')).toBe('Consegna anticipata al 12');
  });
});

describe('nuova nota', () => {
  it('va su un giorno oppure su una promozione', () => {
    expect(problemaNuovaNota({ giorno: '2027-03-15', testo: 'Inventario' })).toBeNull();
    expect(problemaNuovaNota({ idPromo: ID, testo: 'Bozza in ritardo' })).toBeNull();
  });

  it('non su entrambi ne\' su nessuno', () => {
    const messaggio = 'Una nota va su un giorno oppure su una promozione, non su entrambi né su nessuno.';
    expect(problemaNuovaNota({ giorno: '2027-03-15', idPromo: ID, testo: 'x' })).toBe(messaggio);
    expect(problemaNuovaNota({ testo: 'x' })).toBe(messaggio);
    // Valori vuoti valgono come assenti
    expect(problemaNuovaNota({ giorno: '', idPromo: null, testo: 'x' })).toBe(messaggio);
  });

  it('rifiuta un corpo che non e\' un oggetto', () => {
    expect(problemaNuovaNota(null)).toBe('Indica il giorno o la promozione della nota.');
    expect(problemaNuovaNota('nota')).toBe('Indica il giorno o la promozione della nota.');
  });

  it('rifiuta un giorno che non esiste o scritto male', () => {
    expect(problemaNuovaNota({ giorno: '2027-02-30', testo: 'x' })).toBe('Il giorno della nota non è una data valida (AAAA-MM-GG).');
    expect(problemaNuovaNota({ giorno: '15/03/2027', testo: 'x' })).toBe('Il giorno della nota non è una data valida (AAAA-MM-GG).');
  });

  it('rifiuta una promozione che non e\' un UUID', () => {
    expect(problemaNuovaNota({ idPromo: 'PROMO-2027', testo: 'x' })).toBe('La promozione della nota non è valida.');
  });

  it('controlla anche il testo', () => {
    expect(problemaNuovaNota({ giorno: '2027-03-15', testo: '   ' })).toBe('Scrivi il testo della nota.');
    expect(problemaNuovaNota({ idPromo: ID, testo: 'a'.repeat(2001) })).toBe('La nota può avere al massimo 2000 caratteri.');
  });
});

describe('lettura delle note', () => {
  it('per un periodo di al massimo un anno', () => {
    expect(problemaLetturaNote({ dal: '2027-03-01', al: '2027-03-31' })).toBeNull();
    expect(problemaLetturaNote({ dal: '2027-01-01', al: '2027-12-31' })).toBeNull();
    expect(problemaLetturaNote({ dal: '2027-01-01', al: '2028-03-01' })).toBe('Il periodo può essere al massimo di un anno.');
    expect(problemaLetturaNote({ dal: '2027-03-31', al: '2027-03-01' })).toBe('La data di inizio viene dopo la data di fine.');
    expect(problemaLetturaNote({ dal: '2027-03-01' })).toBe('Indica il periodo con due date valide (AAAA-MM-GG).');
    expect(problemaLetturaNote({})).toBe('Indica il periodo con due date valide (AAAA-MM-GG).');
  });

  it('oppure per una promozione, indicata con un UUID', () => {
    expect(problemaLetturaNote({ promo: ID })).toBeNull();
    expect(problemaLetturaNote({ promo: 'PROMO-2027' })).toBe('La promozione non è valida.');
    expect(problemaLetturaNote({ promo: [ID, ID] })).toBe('La promozione non è valida.');
  });

  it('non un periodo e una promozione insieme', () => {
    expect(problemaLetturaNote({ promo: ID, dal: '2027-03-01', al: '2027-03-31' }))
      .toBe('Chiedi le note di un periodo oppure di una promozione, non entrambi.');
    expect(problemaLetturaNote({ promo: ID, dal: '2027-03-01' }))
      .toBe('Chiedi le note di un periodo oppure di una promozione, non entrambi.');
  });

  it('riconosce l\'id di una nota', () => {
    expect(isIdNota(ID)).toBe(true);
    expect(isIdNota(ID.toUpperCase())).toBe(true);
    expect(isIdNota('nota-1')).toBe(false);
    expect(isIdNota(undefined)).toBe(false);
  });
});

describe('cosa puo\' fare l\'utente con una nota', () => {
  it('l\'autore la modifica e la elimina', () => {
    expect(permessiSullaNota(AUTORE, { idUtente: AUTORE, superadmin: false })).toEqual({ modificabile: true, eliminabile: true });
    expect(permessiSullaNota(AUTORE, { idUtente: AUTORE.toUpperCase(), superadmin: false })).toEqual({ modificabile: true, eliminabile: true });
  });

  it('un altro utente non la modifica e non la elimina', () => {
    expect(permessiSullaNota(AUTORE, { idUtente: ALTRO, superadmin: false })).toEqual({ modificabile: false, eliminabile: false });
  });

  it('il Superadmin elimina le note degli altri ma non ne cambia il testo', () => {
    expect(permessiSullaNota(AUTORE, { idUtente: ALTRO, superadmin: true })).toEqual({ modificabile: false, eliminabile: true });
  });

  it('una nota senza autore (utente eliminato) la elimina solo il Superadmin', () => {
    expect(permessiSullaNota(null, { idUtente: ALTRO, superadmin: false })).toEqual({ modificabile: false, eliminabile: false });
    expect(permessiSullaNota(null, { idUtente: ALTRO, superadmin: true })).toEqual({ modificabile: false, eliminabile: true });
    expect(AUTORE_ELIMINATO).toBe('Utente eliminato');
  });
});
