import { describe, expect, it } from 'vitest';
import { applicaModifiche, datiComeOggetto, MASSIMA_LUNGHEZZA_TESTO, problemaDelleModifiche } from '../campi';

const riga = () => ({
  data_fields: { prezzo: '1,99', marca: 'Conad', campo_sconosciuto: { annidato: true } },
  compiled_fields: [
    { label_name: 'DES', paragraph_name: 'P1', content: 'Mozzarella', altro: 1 },
    { label_name: 'PRZ', content: '1,99' },
  ],
  meccanica: '1+1',
  foto: ['g1'],
});

describe('modifiche ai campi grezzi: solo le chiavi toccate', () => {
  it('imposta e toglie chiavi di data_fields, il resto resta com\'è', () => {
    const esito = applicaModifiche(riga(), { data_fields: { imposta: { prezzo: '1,49', formato: '125 g' }, togli: ['marca'] } });
    expect(esito.cambiate).toBe(true);
    expect(esito.colonne).toEqual({
      data_fields: { prezzo: '1,49', formato: '125 g', campo_sconosciuto: { annidato: true } },
    });
    expect(esito.prima).toEqual({ data_fields: { prezzo: '1,99', formato: null, marca: 'Conad' } });
    expect(esito.dopo).toEqual({ data_fields: { prezzo: '1,49', formato: '125 g', marca: null } });
  });

  it('data_fields scritto come testo JSON resta testo', () => {
    const esito = applicaModifiche({ ...riga(), data_fields: JSON.stringify({ prezzo: '1,99' }) }, { data_fields: { imposta: { prezzo: '2,00' } } });
    expect(typeof esito.colonne.data_fields).toBe('string');
    expect(JSON.parse(esito.colonne.data_fields as string)).toEqual({ prezzo: '2,00' });
  });

  it('compiled_fields: cambia il testo della voce indicata, tiene le sue altre chiavi, aggiunge in fondo', () => {
    const esito = applicaModifiche(riga(), {
      compiled_fields: { modifica: [{ indice: 0, content: 'Mozzarella di bufala' }], aggiungi: [{ label_name: 'FMT', content: '125 g' }] },
    });
    expect(esito.colonne.compiled_fields).toEqual([
      { label_name: 'DES', paragraph_name: 'P1', content: 'Mozzarella di bufala', altro: 1 },
      { label_name: 'PRZ', content: '1,99' },
      { label_name: 'FMT', content: '125 g' },
    ]);
    expect(esito.prima).toEqual({ compiled_fields: { 0: 'Mozzarella', 2: null } });
    expect(esito.dopo).toEqual({ compiled_fields: { 0: 'Mozzarella di bufala', 2: '125 g' } });
  });

  it('una voce che non esiste è un errore', () => {
    expect(() => applicaModifiche(riga(), { compiled_fields: { modifica: [{ indice: 5, content: 'x' }] } })).toThrow('la voce 5 non esiste');
  });

  it('meccanica e foto si sostituiscono intere', () => {
    const esito = applicaModifiche(riga(), { meccanica: 'sconto 30%', foto: ['g2', 'g1'] });
    expect(esito.colonne).toEqual({ meccanica: 'sconto 30%', foto: ['g2', 'g1'] });
    expect(esito.prima).toEqual({ meccanica: '1+1', foto: ['g1'] });
  });

  it('una modifica che non cambia niente non tocca la riga', () => {
    const esito = applicaModifiche(riga(), {
      data_fields: { imposta: { prezzo: '1,99' }, togli: ['non_c_e'] },
      compiled_fields: { modifica: [{ indice: 1, content: '1,99' }] },
      meccanica: '1+1',
      foto: ['g1'],
    });
    expect(esito).toEqual({ colonne: {}, prima: {}, dopo: {}, cambiate: false });
  });
});

describe('modifiche ben fatte', () => {
  it('modifiche corrette passano', () => {
    expect(problemaDelleModifiche({ data_fields: { imposta: { a: 1, b: null, c: true, d: 'x' }, togli: ['e'] }, meccanica: '', foto: [] })).toBeNull();
  });

  it.each([
    [null, 'Modifiche mancanti'],
    [{ data_fields: { imposta: [] } }, 'oggetto'],
    [{ data_fields: { imposta: { ' ': 'x' } } }, 'Nome di campo non valido'],
    [{ data_fields: { imposta: { a: { annidato: 1 } } } }, 'Valore non valido'],
    [{ data_fields: { imposta: { a: 'x'.repeat(MASSIMA_LUNGHEZZA_TESTO + 1) } } }, 'Valore non valido'],
    [{ data_fields: { togli: 'a' } }, 'elenco di nomi'],
    [{ compiled_fields: { modifica: [{ indice: -1, content: 'x' }] } }, 'indice e testo'],
    [{ compiled_fields: { aggiungi: [{ label_name: 'X' }] } }, 'testo di ogni voce'],
    [{ meccanica: 3 }, 'meccanica'],
    [{ foto: ['g1', ' '] }, 'foto'],
  ])('%j si rifiuta', (modifiche, motivo) => {
    expect(problemaDelleModifiche(modifiche)).toContain(motivo);
  });
});

describe('datiComeOggetto', () => {
  it('legge un oggetto, un JSON scritto come testo, e nient\'altro', () => {
    expect(datiComeOggetto({ a: 1 })).toEqual({ dati: { a: 1 }, comeTesto: false });
    expect(datiComeOggetto('{"a":1}')).toEqual({ dati: { a: 1 }, comeTesto: true });
    expect(datiComeOggetto('non json')).toEqual({ dati: {}, comeTesto: false });
    expect(datiComeOggetto([1])).toEqual({ dati: {}, comeTesto: false });
  });
});
